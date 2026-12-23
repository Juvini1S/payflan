# Security Policy — PayFlan

The security of **PayFlan** and every self-hosted store running on it is our top priority.

## Security Architecture

- **100% PCI-free by design:** PayFlan never receives, processes, or stores credit or debit card numbers on your server. All payments run through certified embedded iframes or hosted gateway redirects.
- **Encryption at rest:** Gateway credentials, Telegram/Discord/Slack tokens, and webhook secrets are encrypted with **AES-256-GCM** using `ENCRYPTION_KEY`.
- **Signed outbound webhooks & anti-SSRF:** Every outbound webhook is signed with `HMAC-SHA256` (`X-Payments-Signature`) and blocks private/loopback/metadata IP targets.
- **Admin-only sandbox protection:** Payment gateways in `sandbox` mode are hidden from public storefronts and blocked at the checkout API for non-owner visitors.
- **Offline Ed25519 Pro verification:** Commercial `PAYLIC1...` license tokens are cryptographically verified against the embedded official public key.

## Reporting a Vulnerability

If you discover a security vulnerability, **please do not open a public GitHub Issue**.

Report it privately via either channel:
1. **GitHub Security Advisories** (*Security → Advisories → Report a vulnerability* in `Juvini1S/payflan`), or
2. Email directly to **soporte@payflan.com** with subject `[SECURITY]`.

Please include:
- A clear description of the issue and potential impact.
- Reproducible steps or a Proof of Concept (PoC).
- Affected version or commit hash.

We aim to acknowledge reports within **48 hours** and coordinate a fix before any public disclosure.

---

*Política en Español: si encuentras una vulnerabilidad de seguridad en PayFlan, por favor repórtala de forma privada en **GitHub Security Advisories** o escribiendo a **soporte@payflan.com** (asunto `[SECURITY]`). Respondemos en un máximo de 48 horas.*
