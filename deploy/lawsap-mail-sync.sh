#!/usr/bin/env bash
# lawsap-mail-sync - load the LawSap chamber addresses into maddy's alias file.
#
# Each portal (India, US, UK) writes the addresses of its chambers to <state dir>/mail-aliases, one line each:
#     <local>@<lawsap domain>: <head of chamber's email>
# The portals cannot change the mail server themselves. This root job runs when one of those files changes
# (systemd path unit lawsap-mail-sync.path). It accepts only well-formed lines whose address is on that portal's own
# domain, adds mailer@<domain> as a second target (so the chamber may send as its address, and a copy is archived),
# and replaces the block between the BEGIN and END markers in /etc/maddy/aliases. Nothing outside the block is
# touched. maddy re-reads the alias file by itself.
set -euo pipefail

ALIASES=/etc/maddy/aliases
declare -A SRC=( [lawsap.in]=/var/lib/lawyers-diary-prod/mail-aliases [lawsap.com]=/var/lib/lawyers-diary-us/mail-aliases [lawsap.online]=/var/lib/lawyers-diary-uk/mail-aliases )
EMAIL_RE='^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'

block=$(mktemp)
echo "# BEGIN lawsap (written by lawsap-mail-sync; edit the chambers in the app, not here)" > "$block"
for domain in lawsap.in lawsap.com lawsap.online; do
  f=${SRC[$domain]}
  [ -f "$f" ] || continue
  while IFS= read -r line; do
    [[ "$line" =~ ^([a-z0-9][a-z0-9.-]{1,40})@([a-z.]+):\ (.+)$ ]] || continue
    local_part=${BASH_REMATCH[1]}; dom=${BASH_REMATCH[2]}; target=${BASH_REMATCH[3]}
    [ "$dom" = "$domain" ] || continue                                   # a portal may only name its own domain
    [[ "$local_part" == mailer || "$local_part" == postmaster ]] && continue
    [[ "$target" =~ $EMAIL_RE ]] || continue
    echo "$local_part@$domain: mailer@$domain, $target" >> "$block"
  done < "$f"
done
echo "# END lawsap" >> "$block"

new=$(mktemp)
awk '/^# BEGIN lawsap/{skip=1} !skip{print} /^# END lawsap/{skip=0}' "$ALIASES" > "$new"
cat "$block" >> "$new"
if ! cmp -s "$new" "$ALIASES"; then
  cp -p "$ALIASES" "$ALIASES.prev"
  install -o maddy -g maddy -m 644 "$new" "$ALIASES"
  echo "lawsap-mail-sync: $(($(wc -l < "$block") - 2)) chamber address(es) loaded"
fi
rm -f "$block" "$new"
