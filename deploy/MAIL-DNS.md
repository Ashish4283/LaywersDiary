# LawSap mail: DNS records (Hostinger, one set per domain)

The mail server is maddy on the VPS (mail.creative4ai.com, 187.127.145.101). Each chamber sends from its own address,
e.g. `ashish-jiwa@lawsap.in`. These records let other mail systems accept that mail as genuine.

For **each** of lawsap.in, lawsap.com and lawsap.online:

| Type | Name | Value | TTL |
|---|---|---|---|
| MX | @ | `mail.creative4ai.com` (priority 10) | 3600 |
| TXT | @ | `v=spf1 mx a:mail.creative4ai.com ip4:187.127.145.101 -all` (replaces the existing `v=spf1 -all`) | 3600 |
| TXT | default._domainkey | the DKIM value below for that domain | 3600 |
| TXT | _dmarc | `v=DMARC1; p=quarantine; rua=mailto:ashish@creative4ai.com` (replaces `p=reject` until mail is confirmed working) | 3600 |

DKIM values are in `/var/lib/maddy/dkim_keys/<domain>_default.dns` on the server (public keys, safe to publish).

## How it fits together
- maddy serves the three domains next to creative4ai.com (`$(local_domains)` in /etc/maddy/maddy.conf).
- Sending mailboxes `mailer@lawsap.in|com|online`; their passwords are only in /etc/lawyers-diary-{prod,us,uk}.env.
- Each portal writes `/var/lib/lawyers-diary-<portal>/mail-aliases`; the root job `lawsap-mail-sync` (path unit) loads it
  into /etc/maddy/aliases between `# BEGIN lawsap` and `# END lawsap`. maddy lets mailer@ send only as those addresses
  (tested: other lawsap.in addresses and creative4ai.com addresses are refused).
- Mail sent to a chamber address goes to the head of chamber, and a copy stays in the mailer@ mailbox.
