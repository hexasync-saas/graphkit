<!-- Canonical source: bwd://docs/troubleshooting; section 103 -->
### `ROUTING_READER_UNKNOWN`

**Symptom:** The workflow asks to read its connections in a style the designer does not know; a general style was used.

**Cause:** The workflow asks to read its connections in a style the designer does not know; a general style was used.

**What to change:** Set routingReaderId to one of the registered/built-in reader ids, or register the requested custom reader. Leaving the unknown id uses generic built-in fallback routing and keeps the diagnostic.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-routing-reader-ambiguous"></a>
