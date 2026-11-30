/**
 * ProofNest Reusable SMTP Email Service
 *
 * Configures a resilient Nodemailer transport for notification delivery.
 * Supports Gmail SMTP (Port 465 SSL / Port 587 STARTTLS) and generic SMTP.
 * Sanitizes all errors to ensure credentials and passwords are never leaked.
 */

const nodemailer = require('nodemailer');

class EmailService {
  constructor(customConfig = null) {
    this.customConfig = customConfig;
    this.transporter = null;
  }

  /**
   * Retrieves and validates the current SMTP configuration from environment or custom options.
   * Normalizes accidental whitespace in credentials without logging sensitive values.
   */
  getConfig() {
    if (this.customConfig) {
      return this.customConfig;
    }

    const host = process.env.SMTP_HOST || process.env.EMAIL_HOST || 'smtp.gmail.com';
    const port = parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT || '465', 10);
    const secureEnv = process.env.SMTP_SECURE;
    const secure = secureEnv !== undefined ? secureEnv === 'true' || secureEnv === '1' : port === 465;
    const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
    const rawPass = process.env.SMTP_PASSWORD || process.env.EMAIL_PASSWORD || '';
    // Normalize accidental whitespace in copied Google App Passwords
    const pass = rawPass.replace(/\s+/g, '');
    const from = (process.env.SMTP_FROM || process.env.EMAIL_FROM || user || 'ProofNest <noreply@proofnest.com>').trim();
    const enabled = process.env.NOTIFICATION_EMAIL_ENABLED === 'true' || process.env.NOTIFICATION_EMAIL_ENABLED === '1';

    return {
      enabled,
      host,
      port,
      secure,
      user,
      pass,
      from
    };
  }

  /**
   * Validates whether SMTP credentials are present and structurally sound.
   */
  validateConfig(config = this.getConfig()) {
    const errors = [];
    if (!config.host) errors.push('SMTP host is required');
    if (!config.port || isNaN(config.port) || config.port < 1 || config.port > 65535) {
      errors.push('SMTP port must be a valid port number (e.g. 465 or 587)');
    }
    if (!config.user) errors.push('SMTP user (sender email) is required');
    if (!config.pass) errors.push('SMTP password (App Password) is required');

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Returns or initializes the Nodemailer transport singleton.
   */
  getTransporter(config = this.getConfig()) {
    if (this.transporter) {
      return this.transporter;
    }

    const transportOptions = {
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass
      },
      connectionTimeout: 10000, // 10s
      greetingTimeout: 10000,
      socketTimeout: 15000
    };

    this.transporter = nodemailer.createTransporter ? nodemailer.createTransporter(transportOptions) : nodemailer.createTransport(transportOptions);
    return this.transporter;
  }

  /**
   * Safely verifies SMTP connection and authentication credentials without throwing unhandled exceptions.
   * Strips any credential strings from error details.
   */
  async verifyConnection(config = this.getConfig()) {
    const validation = this.validateConfig(config);
    if (!validation.isValid) {
      return {
        success: false,
        error: `Configuration incomplete: ${validation.errors.join(', ')}`
      };
    }

    try {
      const transporter = this.getTransporter(config);
      await transporter.verify();
      return {
        success: true,
        message: `SMTP connection and authentication verified successfully with ${config.host}:${config.port}`
      };
    } catch (err) {
      const sanitizedMessage = this.sanitizeError(err, config.pass);
      return {
        success: false,
        code: err.code || 'SMTP_VERIFY_FAILED',
        responseCode: err.responseCode,
        error: sanitizedMessage
      };
    }
  }

  /**
   * Sends a single email with HTML and text representation.
   */
  async sendEmail({ to, subject, text, html }, config = this.getConfig()) {
    if (!to || !to.includes('@')) {
      throw new Error('Invalid recipient email address.');
    }
    if (!subject) {
      throw new Error('Email subject is required.');
    }
    if (!text && !html) {
      throw new Error('Email body (text or html) is required.');
    }

    const transporter = this.getTransporter(config);

    const mailOptions = {
      from: config.from,
      to,
      subject,
      text: text || '',
      html: html || undefined
    };

    try {
      const info = await transporter.sendMail(mailOptions);
      return {
        success: true,
        messageId: info.messageId,
        accepted: info.accepted || [to],
        rejected: info.rejected || [],
        response: info.response
      };
    } catch (err) {
      const sanitizedMessage = this.sanitizeError(err, config.pass);
      const error = new Error(`Email delivery failed: ${sanitizedMessage}`);
      error.code = err.code || 'EMAIL_SEND_FAILED';
      error.responseCode = err.responseCode;
      throw error;
    }
  }

  /**
   * Strips passwords and sensitive fragments from error messages.
   */
  sanitizeError(err, passwordToMask = '') {
    if (!err) return 'Unknown error';
    let msg = err.message || String(err);
    if (passwordToMask && passwordToMask.length > 2) {
      msg = msg.split(passwordToMask).join('***');
    }
    return msg;
  }
}

module.exports = EmailService;
module.exports.emailService = new EmailService();
