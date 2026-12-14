#!/bin/sh
# Push notification (ntfy) when contact-form messages have not been e-mailed
# for over an hour, e.g. after the mailbox password changed. Repeated once a
# day while it lasts, and one more when everything is sent again.
# Run every 15 minutes by contact-mail-alert.timer.
set -eu

DB="${DB:-/var/lib/site/site.db}"
NTFY_URL="${NTFY_URL:-http://127.0.0.1:3004/alerts}"
TOKEN="$(cat "$CREDENTIALS_DIRECTORY/ntfy-token")"
FAILING="$STATE_DIRECTORY/failing"   # exists while there is a problem; its age = last alert

notify() { # title priority tags, body on stdin
    curl -fsS -o /dev/null --max-time 30 -H "Authorization: Bearer $TOKEN" \
        -H "Title: $1" -H "Priority: $2" -H "Tags: $3" --data-binary @- "$NTFY_URL"
}

unsent="$(sqlite3 "$DB" "SELECT count(*) FROM messages WHERE sent_at IS NULL
    AND created_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')")"

if [ "$unsent" -gt 0 ]; then
    # New problem, or still there a day after the last alert.
    if [ ! -e "$FAILING" ] || [ -n "$(find "$FAILING" -mmin +1440)" ]; then
        error="$(sqlite3 "$DB" "SELECT coalesce(substr(last_error, 1, 300), 'not tried: e-mail not configured')
            FROM messages WHERE sent_at IS NULL ORDER BY last_error IS NULL, id DESC LIMIT 1")"
        printf '%s contact message(s) not e-mailed for over an hour. They are kept and will be sent once it works.\nLast error: %s\nDetails: journalctl -u site\n' \
            "$unsent" "$error" | notify "johanbaskovec.fr: contact e-mail not working" high warning
        touch "$FAILING"
        echo "alert sent: $unsent unsent message(s)"
    fi
elif [ -e "$FAILING" ]; then
    echo "All contact messages have been e-mailed." | notify "johanbaskovec.fr: contact e-mail works again" default white_check_mark
    rm "$FAILING"
    echo "recovery sent"
fi
