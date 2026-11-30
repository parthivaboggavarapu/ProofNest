#!/usr/bin/env node

/**
 * ProofNest One-Time SMTP Delivery Test Script
 *
 * Safely verifies SMTP connection and sends exactly ONE sample warranty reminder.
 * Usage: node scripts/sendTestEmail.js [--to recipient@example.com]
 * or:    npm run email:test -- --to recipient@example.com
 */

const path = require('path');
const dotenv = require('dotenv');

// Load environment from backend/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const { emailService } = require('../services/emailService');

const parseArguments = () => {
  const args = process.argv.slice(2);
  let recipient = 'parthivaaneesh@gmail.com';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--to' && args[i + 1]) {
      recipient = args[i + 1];
      i++;
    } else if (args[i].startsWith('--to=')) {
      recipient = args[i].split('=')[1];
    }
  }

  return { recipient };
};

const runTest = async () => {
  console.log('===================================================================');
  console.log('  ProofNest SMTP Real Delivery Verification');
  console.log('===================================================================');

  const { recipient } = parseArguments();
  const config = emailService.getConfig();

  console.log('\n[1/3] Validating SMTP Configuration...');
  console.log(`  SMTP Host:     ${config.host}`);
  console.log(`  SMTP Port:     ${config.port} (${config.secure ? 'SSL/TLS' : 'STARTTLS'})`);
  console.log(`  Sender Email:  ${config.user || '(not set)'}`);
  console.log(`  From Header:   ${config.from}`);
  console.log(`  Target Email:  ${recipient}`);

  const validation = emailService.validateConfig(config);
  if (!validation.isValid) {
    console.error('\n[Configuration Error]:');
    validation.errors.forEach((err) => console.error(`  - ${err}`));
    process.exit(1);
  }

  // Pre-check for common Google App Password pitfalls
  const rawPass = process.env.SMTP_PASSWORD || process.env.EMAIL_PASSWORD || '';
  const trimmedLen = rawPass.replace(/\s+/g, '').length;
  if (config.host.includes('gmail.com') && trimmedLen !== 16) {
    console.warn('\n[Credential Advisory]:');
    console.warn(`  Password length is ${trimmedLen} characters.`);
    console.warn('  Google App Passwords are strictly 16 characters (e.g. 4 groups of 4 letters).');
    console.warn('  If this is your standard Gmail account password, Gmail SMTP will reject it with EAUTH (535-5.7.8).');
  }

  console.log('\n[2/3] Verifying SMTP Connection & Authentication...');
  const verifyResult = await emailService.verifyConnection(config);

  if (!verifyResult.success) {
    console.error('\n[SMTP Verification Failed]:');
    console.error(`  Code:     ${verifyResult.code || 'UNKNOWN'}`);
    if (verifyResult.responseCode) {
      console.error(`  HTTP/SMTP Code: ${verifyResult.responseCode}`);
    }
    console.error(`  Details:  ${verifyResult.error}`);
    console.error('\nAborting test email send because SMTP verification failed.');
    process.exit(1);
  }

  console.log(`  [PASS] ${verifyResult.message}`);

  console.log('\n[3/3] Sending One Sample Warranty Reminder Email...');
  const subject = 'ProofNest Test — Warranty Expires in 3 Days';
  const textBody = `Hello,

This is a test notification from ProofNest.

Example warranty reminder:

Your product warranty expires in 3 days.

Please review your product details and warranty information in ProofNest.

This is a test message. It is not associated with a real product record or an actual warranty expiry.

Thank you,
ProofNest Team`;

  const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>ProofNest Warranty Reminder Test</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2937; margin: 0; padding: 20px; background-color: #f3f4f6; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e5e7eb; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: #1e3a8a; padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 700; }
    .content { padding: 32px 24px; }
    .badge { display: inline-block; background: #fef3c7; color: #92400e; font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 9999px; margin-bottom: 16px; }
    .callout { background: #f8fafc; border-left: 4px solid #3b82f6; padding: 16px; margin: 20px 0; border-radius: 4px; }
    .footer { padding: 20px; font-size: 12px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; background: #f9fafb; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>ProofNest</h1>
    </div>
    <div class="content">
      <span class="badge">Sample Notification</span>
      <p>Hello,</p>
      <p>This is a test notification from ProofNest.</p>
      <div class="callout">
        <strong>Example warranty reminder:</strong><br>
        Your product warranty expires in <strong>3 days</strong>.
      </div>
      <p>Please review your product details and warranty information in ProofNest.</p>
      <p style="font-size: 13px; color: #6b7280; font-style: italic;">
        This is a test message. It is not associated with a real product record or an actual warranty expiry.
      </p>
      <p>Thank you,<br><strong>ProofNest Team</strong></p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ProofNest. All rights reserved.
    </div>
  </div>
</body>
</html>
`;

  try {
    const sendResult = await emailService.sendEmail({
      to: recipient,
      subject,
      text: textBody,
      html: htmlBody
    }, config);

    console.log('\n===================================================================');
    console.log('  Email Sent Successfully!');
    console.log('===================================================================');
    console.log(`  Message ID: ${sendResult.messageId}`);
    console.log(`  Accepted:   ${sendResult.accepted.join(', ')}`);
    if (sendResult.rejected && sendResult.rejected.length > 0) {
      console.warn(`  Rejected:   ${sendResult.rejected.join(', ')}`);
    }
    console.log(`  Response:   ${sendResult.response}`);
    console.log('\nNOTE: Please check Inbox, Spam, and Promotions folders for delivery.');
    process.exit(0);
  } catch (err) {
    console.error('\n[Delivery Failed]:', err.message);
    process.exit(1);
  }
};

if (require.main === module) {
  runTest().catch((err) => {
    console.error('Fatal error during test execution:', err.message);
    process.exit(1);
  });
}

module.exports = { runTest };
