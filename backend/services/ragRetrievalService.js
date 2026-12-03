/**
 * ProofNest Hybrid RAG Retrieval Service
 *
 * Performs:
 * 1. Natural-language query understanding (intent & entity extraction).
 * 2. User-scoped MongoDB retrieval across Products, Warranties, Repairs, and Documents.
 * 3. Exact portfolio-wide financial and warranty aggregations (never truncated).
 * 4. Lexical retrieval over Document metadata, extractedData, and extractedText.
 * 5. Friendly source attribution for every retrieved record.
 */

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "did", "do",
  "does", "for", "from", "get", "have", "how", "i", "in", "is", "it", "last",
  "me", "most", "much", "my", "next", "of", "on", "or", "paid", "pay", "please",
  "show", "tell", "the", "this", "to", "total", "was", "what", "when", "which",
  "who", "with", "you", "your",
]);

const MAX_RETRIEVED_PRODUCTS = 100;
const MAX_RETRIEVED_REPAIRS = 50;
const MAX_RETRIEVED_DOCS = 15;
const MAX_DOC_SNIPPET_CHARS = 1200;

const formatDateInTimezone = (dateValue, timeZone) => {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
};

const diffDaysCalendar = (fromDateStr, toDateStr) => {
  if (!fromDateStr || !toDateStr) return null;
  const [fy, fm, fd] = fromDateStr.split("-").map(Number);
  const [ty, tm, td] = toDateStr.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
};

const normalizeQueryText = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/\b([a-z]+)'s\b/g, "$1")
    .replace(/\b(repairing|repaired|repaires|repaire|repairs)\b/g, "repair")
    .trim();

const tokenize = (text) =>
  normalizeQueryText(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

const analyzeQuery = (message, history = [], focusedProductId = null) => {
  const clean = normalizeQueryText(message);
  const recentHistoryText = (history || [])
    .slice(-4)
    .map((h) => h && h.content)
    .filter(Boolean)
    .join(" ");
  const queryTokens = tokenize(clean);
  const contextTokens = Array.from(new Set([...queryTokens, ...tokenize(recentHistoryText)]));

  const intents = {
    repair: /\b(repair|service|maintenance|fix|fixed|claim|ticket)\b/.test(clean),
    warranty: /\b(warrant|warranty|warranties|expir|expires|expiry|expiring|coverage|valid|renew)\b/.test(clean),
    purchase: /\b(purchase|spent|spend|spending|paid|pay|cost|price|expensive|value|worth|money|category|categories|how much|total|amount)\b/.test(clean),
    document: /\b(invoice|invoices|receipt|receipts|certificate|certificates|manual|manuals|document|documents|doc|file|attached|attachment|pdf)\b/.test(clean),
    missing: /\b(missing|incomplete|without|no invoice|not have|don't have|doesn't have|unattached|blank|not set)\b/.test(clean),
    listAll: /\b(all|list|show|how many|summarize|summary|overview|what do i|products|items)\b/.test(clean),
  };

  // Explicit 12-intent classification (repair strictly takes precedence over generic financial words)
  let primaryIntent = "GENERAL_ASSISTANCE";
  if (intents.document) {
    primaryIntent = "DOCUMENT_SEARCH";
  } else if (intents.repair) {
    if (focusedProductId) {
      primaryIntent = "PRODUCT_REPAIR_HISTORY";
    } else if (/\b(last|latest|recent|history|log|list|show)\b/.test(clean) && !/\b(total|amount|spent|spend|cost|expenditure|much)\b/.test(clean)) {
      primaryIntent = "REPAIR_HISTORY";
    } else {
      primaryIntent = "REPAIR_EXPENSE_SUMMARY";
    }
  } else if (intents.warranty) {
    if (/\b(expired|past)\b/.test(clean)) {
      primaryIntent = "EXPIRED_WARRANTIES";
    } else if (/\b(active|valid|covered)\b/.test(clean) && !/\b(next|first|soon|expir)\b/.test(clean)) {
      primaryIntent = "ACTIVE_WARRANTIES";
    } else {
      primaryIntent = "WARRANTY_EXPIRY";
    }
  } else if (intents.purchase) {
    primaryIntent = /\b(category|electronics|appliances|furniture|fashion)\b/.test(clean)
      ? "PURCHASE_BY_CATEGORY"
      : "PURCHASE_SUMMARY";
  } else if (focusedProductId) {
    primaryIntent = "PRODUCT_DETAILS";
  } else if (intents.listAll) {
    primaryIntent = "PRODUCT_LIST";
  }

  return {
    rawMessage: message,
    cleanMessage: clean,
    queryTokens,
    contextTokens,
    intents,
    primaryIntent,
  };
};

const scoreTextMatch = (haystack, queryTokens, contextTokens) => {
  const lower = String(haystack || "").toLowerCase();
  if (!lower) return 0;
  let score = 0;
  for (const tok of queryTokens) {
    if (lower.includes(tok)) score += 3;
  }
  for (const tok of contextTokens) {
    if (lower.includes(tok)) score += 1;
  }
  return score;
};

const buildDocumentSnippet = (doc, queryTokens) => {
  const fullText = String(doc.extractedText || "").trim();
  if (!fullText) return "";
  if (fullText.length <= MAX_DOC_SNIPPET_CHARS) return fullText;
  const lines = fullText.split(/\r?\n/);
  const matched = lines.filter((line) =>
    queryTokens.some((tok) => line.toLowerCase().includes(tok))
  );
  if (matched.length > 0) {
    return matched.join("\n").slice(0, MAX_DOC_SNIPPET_CHARS);
  }
  return fullText.slice(0, MAX_DOC_SNIPPET_CHARS);
};

const retrieveUserRagContext = async ({
  userId,
  message = "",
  history = [],
  focusedProductId = null,
  focusedDocumentId = null,
  ocrEnabled = false,
  ProductModel,
  RepairModel,
  DocumentModel,
  timeZone = process.env.APP_TIMEZONE || "Asia/Kolkata",
}) => {
  const todayStr = formatDateInTimezone(new Date(), timeZone);
  const queryAnalysis = analyzeQuery(message, history, focusedProductId);

  const [rawProducts, rawRepairs, rawDocuments] = await Promise.all([
    ProductModel
      ? ProductModel.find({ user: userId })
          .select("name brand model category purchaseDate purchasePrice warrantyExpiry status")
          .sort({ createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    RepairModel && typeof RepairModel.find === "function"
      ? RepairModel.find({ user: userId })
          .select("product issue description repairCost repairDate status notes")
          .sort({ repairDate: -1, createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    DocumentModel && typeof DocumentModel.find === "function"
      ? DocumentModel.find({ user: userId })
          .select("product title type fileName mimeType fileSize extractedText extractedData uploadedAt")
          .sort({ uploadedAt: -1, createdAt: -1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const productNameById = new Map();
  for (const p of rawProducts) {
    productNameById.set(p._id.toString(), p.name);
  }

  // Group repairs by product and compute exact repair aggregations
  const repairsByProduct = new Map();
  let totalRepairCost = 0;
  let mostExpensiveRepair = null;
  let latestRepair = null;
  const mappedRepairs = [];

  for (const r of rawRepairs) {
    const pid = r.product ? r.product.toString() : null;
    const productName = pid ? productNameById.get(pid) || "Unknown Product" : "Unknown Product";
    const cost =
      typeof r.repairCost === "number" && Number.isFinite(r.repairCost) ? r.repairCost : 0;
    const repairDateStr = formatDateInTimezone(r.repairDate, timeZone);
    totalRepairCost += cost;

    const repairRecord = {
      id: r._id.toString(),
      productId: pid,
      productName,
      issue: r.issue,
      description: r.description || null,
      repairCost: cost,
      repairDate: repairDateStr,
      status: r.status || "requested",
      notes: r.notes || null,
    };
    mappedRepairs.push(repairRecord);

    if (!latestRepair) {
      latestRepair = repairRecord;
    }
    if (!mostExpensiveRepair || cost > mostExpensiveRepair.repairCost) {
      mostExpensiveRepair = repairRecord;
    }
    if (pid) {
      if (!repairsByProduct.has(pid)) repairsByProduct.set(pid, []);
      repairsByProduct.get(pid).push(repairRecord);
    }
  }

  // Group documents by product
  const docsByProduct = new Map();
  const mappedDocuments = rawDocuments.map((d) => {
    const pid = d.product ? d.product.toString() : null;
    const productName = pid ? productNameById.get(pid) || null : null;
    const hasExtractedText = typeof d.extractedText === "string" && d.extractedText.trim() !== "";
    const hasExtractedData = Boolean(d.extractedData && Object.keys(d.extractedData).length > 0);
    const searchableText = `${d.title || ""} ${d.fileName || ""} ${d.type || ""} ${productName || ""} ${
      hasExtractedData ? JSON.stringify(d.extractedData) : ""
    } ${d.extractedText || ""}`;

    const docRecord = {
      id: d._id.toString(),
      productId: pid,
      productName,
      title: d.title,
      type: d.type,
      fileName: d.fileName,
      mimeType: d.mimeType,
      uploadedAt: formatDateInTimezone(d.uploadedAt, timeZone),
      hasSearchableText: hasExtractedText || hasExtractedData,
      extractedData: d.extractedData || null,
      snippet: buildDocumentSnippet(d, queryAnalysis.queryTokens),
      _score:
        (focusedDocumentId && d._id.toString() === focusedDocumentId ? 100 : 0) +
        (focusedProductId && pid === focusedProductId ? 50 : 0) +
        scoreTextMatch(searchableText, queryAnalysis.queryTokens, queryAnalysis.contextTokens),
    };
    if (pid) {
      if (!docsByProduct.has(pid)) docsByProduct.set(pid, []);
      docsByProduct.get(pid).push(docRecord);
    }
    return docRecord;
  });

  // Compute exact product & warranty aggregations across ALL products
  let totalPurchaseValue = 0;
  let pricedProductsCount = 0;
  let mostExpensiveProduct = null;
  let activeWarrantiesCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let noWarrantyCount = 0;
  let closestUpcomingExpiry = null;
  const spendingByCategory = {};
  const productsWithoutDocuments = [];
  const missingInfoProducts = [];

  const allProducts = rawProducts.map((p) => {
    const pid = p._id.toString();
    const purchaseDate = formatDateInTimezone(p.purchaseDate, timeZone);
    const warrantyExpiry = formatDateInTimezone(p.warrantyExpiry, timeZone);
    const daysRemaining = warrantyExpiry ? diffDaysCalendar(todayStr, warrantyExpiry) : null;

    let warrantyStatus = "no_warranty";
    if (daysRemaining !== null) {
      if (daysRemaining < 0) {
        warrantyStatus = "expired";
        expiredCount += 1;
      } else if (daysRemaining <= 30) {
        warrantyStatus = "expiring_soon";
        activeWarrantiesCount += 1;
        expiringSoonCount += 1;
      } else {
        warrantyStatus = "active";
        activeWarrantiesCount += 1;
      }

      if (
        daysRemaining >= 0 &&
        (!closestUpcomingExpiry || daysRemaining < closestUpcomingExpiry.daysRemaining)
      ) {
        closestUpcomingExpiry = {
          productId: pid,
          productName: p.name,
          warrantyExpiry,
          daysRemaining,
        };
      }
    } else {
      noWarrantyCount += 1;
    }

    const purchasePrice =
      typeof p.purchasePrice === "number" && Number.isFinite(p.purchasePrice)
        ? p.purchasePrice
        : null;
    if (purchasePrice !== null && purchasePrice > 0) {
      totalPurchaseValue += purchasePrice;
      pricedProductsCount += 1;
      if (!mostExpensiveProduct || purchasePrice > mostExpensiveProduct.purchasePrice) {
        mostExpensiveProduct = {
          id: pid,
          name: p.name,
          brand: p.brand || null,
          category: p.category || null,
          purchasePrice,
        };
      }
    }

    const cat = p.category || "Uncategorized";
    if (!spendingByCategory[cat]) {
      spendingByCategory[cat] = { count: 0, totalPurchaseValue: 0 };
    }
    spendingByCategory[cat].count += 1;
    if (purchasePrice !== null) {
      spendingByCategory[cat].totalPurchaseValue =
        Math.round((spendingByCategory[cat].totalPurchaseValue + purchasePrice) * 100) / 100;
    }

    const productRepairs = repairsByProduct.get(pid) || [];
    const productRepairCost =
      Math.round(productRepairs.reduce((sum, r) => sum + r.repairCost, 0) * 100) / 100;
    const productDocs = docsByProduct.get(pid) || [];

    if (productDocs.length === 0) {
      productsWithoutDocuments.push(p.name);
    }
    const missingFields = [];
    if (!p.brand) missingFields.push("brand");
    if (!purchaseDate) missingFields.push("purchaseDate");
    if (purchasePrice === null || purchasePrice === 0) missingFields.push("purchasePrice");
    if (!warrantyExpiry) missingFields.push("warrantyExpiry");
    if (productDocs.length === 0) missingFields.push("invoice/document");
    if (missingFields.length > 0) {
      missingInfoProducts.push({ name: p.name, missingFields });
    }

    const searchable = `${p.name} ${p.brand || ""} ${p.model || ""} ${p.category || ""}`;
    const score =
      (focusedProductId && pid === focusedProductId ? 100 : 0) +
      scoreTextMatch(searchable, queryAnalysis.queryTokens, queryAnalysis.contextTokens);

    return {
      id: pid,
      name: p.name,
      brand: p.brand || null,
      model: p.model || null,
      category: p.category || null,
      purchaseDate,
      purchasePrice,
      warrantyExpiry,
      warrantyStatus,
      daysRemaining,
      status: p.status || null,
      repairCount: productRepairs.length,
      totalRepairCost: productRepairCost,
      repairs: productRepairs.slice(0, 10),
      documentCount: productDocs.length,
      documents: productDocs.slice(0, 5).map(({ _score, ...rest }) => rest),
      _score: score,
    };
  });

  // Rank products by relevance; if focusedProductId is set, scope retrieved lists to that product
  const sortedProducts = [...allProducts].sort((a, b) => b._score - a._score);
  const scopedProducts = focusedProductId
    ? sortedProducts.filter((p) => p.id === focusedProductId)
    : sortedProducts;
  const retrievedProducts = scopedProducts
    .slice(0, MAX_RETRIEVED_PRODUCTS)
    .map(({ _score, ...rest }) => rest);

  // Rank repairs by relevance + recency (scoped if focusedProductId is set)
  const scopedRepairs = focusedProductId
    ? mappedRepairs.filter((r) => r.productId === focusedProductId)
    : mappedRepairs;
  const scoredRepairs = scopedRepairs
    .map((r) => ({
      ...r,
      _score:
        (focusedProductId && r.productId === focusedProductId ? 100 : 0) +
        scoreTextMatch(
          `${r.productName} ${r.issue} ${r.notes || ""} ${r.status}`,
          queryAnalysis.queryTokens,
          queryAnalysis.contextTokens
        ),
    }))
    .sort((a, b) => b._score - a._score)
    .slice(0, MAX_RETRIEVED_REPAIRS)
    .map(({ _score, ...rest }) => rest);

  // Rank documents by lexical score (scoped if focusedProductId is set)
  const scopedDocuments = focusedProductId
    ? mappedDocuments.filter((d) => d.productId === focusedProductId)
    : mappedDocuments;
  const retrievedDocuments = [...scopedDocuments]
    .sort((a, b) => b._score - a._score)
    .slice(0, MAX_RETRIEVED_DOCS)
    .map(({ _score, ...rest }) => rest);

  // Build accurate source attribution list from retrieved records
  const retrievalSources = [];
  const matchedProducts = allProducts.filter((p) => p._score > 0);
  const sourceProducts = matchedProducts.length > 0 ? matchedProducts : retrievedProducts.slice(0, 5);
  for (const p of sourceProducts.slice(0, 5)) {
    retrievalSources.push({
      type: "product",
      id: p.id,
      label: `${p.name} product record`,
    });
  }
  if (queryAnalysis.intents.repair || matchedProducts.some((p) => p.repairCount > 0)) {
    for (const r of scoredRepairs.slice(0, 5)) {
      retrievalSources.push({
        type: "repair",
        id: r.id,
        productId: r.productId,
        label: `${r.productName} repair record (${r.issue})`,
      });
    }
  }
  if (queryAnalysis.intents.document || focusedDocumentId) {
    for (const d of retrievedDocuments.slice(0, 5)) {
      retrievalSources.push({
        type: "document",
        id: d.id,
        productId: d.productId,
        label: `${d.title || d.fileName} (${d.type})`,
      });
    }
  }

  const roundedPurchase = Math.round(totalPurchaseValue * 100) / 100;
  const roundedRepairs = Math.round(totalRepairCost * 100) / 100;

  return {
    focusedProductId: focusedProductId || null,
    queryAnalysis: {
      primaryIntent: queryAnalysis.primaryIntent,
      intents: queryAnalysis.intents,
      tokens: queryAnalysis.queryTokens,
    },
    products: retrievedProducts,
    repairs: scoredRepairs,
    documents: retrievedDocuments,
    retrievalSources,
    ocrDisabled: !ocrEnabled,
    summary: {
      totalProducts: allProducts.length,
      includedProductsCount: retrievedProducts.length,
      productsTruncated: allProducts.length > MAX_RETRIEVED_PRODUCTS,
      totalPurchaseValue: roundedPurchase,
      pricedProductsCount,
      mostExpensiveProduct,
      spendingByCategory,
      totalRepairsCount: mappedRepairs.length,
      totalRepairCost: roundedRepairs,
      totalCombinedCost: Math.round((roundedPurchase + roundedRepairs) * 100) / 100,
      mostExpensiveRepair,
      latestRepair,
      activeWarrantiesCount,
      expiringSoonCount,
      expiredCount,
      noWarrantyCount,
      closestUpcomingExpiry,
      totalDocumentsCount: mappedDocuments.length,
      productsWithoutDocuments,
      missingInfoProducts: missingInfoProducts.slice(0, 20),
      asOfDate: todayStr,
      timeZone,
    },
  };
};

module.exports = {
  analyzeQuery,
  retrieveUserRagContext,
};
