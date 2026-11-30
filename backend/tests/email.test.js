const assert = require('node:assert/strict');
const test = require('node:test');
const EmailService = require('../services/emailService');

test('EmailService - Configuration & Validation', async (t) => {
  await t.test('parses and normalizes configuration correctly', () => {
    const rawConfig = {
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'testuser@gmail.com',
      pass: ' abcd efgh ijkl mnop ', // Raw with whitespace
      from: 'ProofNest <testuser@gmail.com>'
    };

    const service = new EmailService(rawConfig);
    const config = service.getConfig();

    assert.strictEqual(config.host, 'smtp.gmail.com');
    assert.strictEqual(config.port, 465);
    assert.strictEqual(config.secure, true);
    assert.strictEqual(config.user, 'testuser@gmail.com');
    assert.strictEqual(config.from, 'ProofNest <testuser@gmail.com>');
  });

  await t.test('detects missing or invalid configuration parameters', () => {
    const service = new EmailService();

    const emptyConfig = { host: '', port: null, user: '', pass: '' };
    const result = service.validateConfig(emptyConfig);

    assert.strictEqual(result.isValid, false);
    assert.ok(result.errors.some((e) => e.includes('host')));
    assert.ok(result.errors.some((e) => e.includes('port')));
    assert.ok(result.errors.some((e) => e.includes('user')));
    assert.ok(result.errors.some((e) => e.includes('password')));
  });

  await t.test('handles email disabled condition without network calls', () => {
    const service = new EmailService({
      enabled: false,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'test@example.com',
      pass: 'secretpass',
      from: 'ProofNest <test@example.com>'
    });

    const config = service.getConfig();
    assert.strictEqual(config.enabled, false);
  });
});

test('EmailService - Mocked SMTP Delivery & Invariants', async (t) => {
  const SECRET_PASSWORD = 'super-secret-app-password-1234';

  await t.test('successfully sends exactly one email via mocked transporter', async () => {
    let sendMailCallCount = 0;
    let sentOptions = null;

    const mockTransporter = {
      sendMail: async (options) => {
        sendMailCallCount++;
        sentOptions = options;
        return {
          messageId: '<test-msg-id-12345@gmail.com>',
          accepted: [options.to],
          rejected: [],
          response: '250 2.0.0 OK test-response'
        };
      }
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    const result = await service.sendEmail({
      to: 'parthivaaneesh@gmail.com',
      subject: 'ProofNest Test — Warranty Expires in 3 Days',
      text: 'Test warranty reminder body',
      html: '<p>Test warranty reminder HTML</p>'
    });

    assert.strictEqual(sendMailCallCount, 1, 'Exactly one email sent per execution');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.messageId, '<test-msg-id-12345@gmail.com>');
    assert.deepStrictEqual(result.accepted, ['parthivaaneesh@gmail.com']);
    assert.strictEqual(sentOptions.to, 'parthivaaneesh@gmail.com');
    assert.strictEqual(sentOptions.subject, 'ProofNest Test — Warranty Expires in 3 Days');
  });

  await t.test('handles SMTP authentication failure and sanitizes password from error', async () => {
    const mockTransporter = {
      sendMail: async () => {
        const error = new Error(`Invalid login: 535-5.7.8 BadCredentials with password ${SECRET_PASSWORD}`);
        error.code = 'EAUTH';
        error.responseCode = 535;
        throw error;
      }
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    await assert.rejects(
      async () => {
        await service.sendEmail({
          to: 'parthivaaneesh@gmail.com',
          subject: 'Warranty Reminder',
          text: 'Body'
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'EAUTH');
        assert.strictEqual(err.responseCode, 535);
        // Verify password is NOT present in the sanitized error message
        assert.ok(!err.message.includes(SECRET_PASSWORD), 'Password must be completely stripped from error message');
        assert.ok(err.message.includes('***'), 'Password was masked with ***');
        return true;
      }
    );
  });

  await t.test('handles connection timeout gracefully without leaking internals', async () => {
    const mockTransporter = {
      sendMail: async () => {
        const error = new Error('Connection timed out connecting to smtp.gmail.com:465');
        error.code = 'ETIMEDOUT';
        throw error;
      }
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    await assert.rejects(
      async () => {
        await service.sendEmail({
          to: 'recipient@example.com',
          subject: 'Timeout Test',
          text: 'Body'
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'ETIMEDOUT');
        assert.ok(err.message.includes('Connection timed out'));
        return true;
      }
    );
  });

  await t.test('rejects invalid recipient email without invoking transport', async () => {
    let transportCalled = false;
    const mockTransporter = {
      sendMail: async () => {
        transportCalled = true;
      }
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    await assert.rejects(
      async () => {
        await service.sendEmail({
          to: 'not-an-email',
          subject: 'Test',
          text: 'Body'
        });
      },
      /Invalid recipient email/
    );

    assert.strictEqual(transportCalled, false, 'Transport was not invoked for invalid recipient');
  });

  await t.test('mocked verifyConnection validates successful connection', async () => {
    const mockTransporter = {
      verify: async () => true
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    const result = await service.verifyConnection();
    assert.strictEqual(result.success, true);
    assert.ok(result.message.includes('verified successfully'));
  });

  await t.test('mocked verifyConnection reports sanitized authentication failure', async () => {
    const mockTransporter = {
      verify: async () => {
        const err = new Error(`535 5.7.8 Username and Password not accepted with pass: ${SECRET_PASSWORD}`);
        err.code = 'EAUTH';
        err.responseCode = 535;
        throw err;
      }
    };

    const service = new EmailService({
      enabled: true,
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'proofnest@gmail.com',
      pass: SECRET_PASSWORD,
      from: 'ProofNest <proofnest@gmail.com>'
    });
    service.transporter = mockTransporter;

    const result = await service.verifyConnection();
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.code, 'EAUTH');
    assert.strictEqual(result.responseCode, 535);
    assert.ok(!result.error.includes(SECRET_PASSWORD), 'Password masked');
  });
});
