function createCache(ttlMs, maxEntries = 1000) {
    const entries = new Map();

    return {
        get(key, now = Date.now()) {
            const entry = entries.get(key);
            if (!entry) {
                return undefined;
            }
            if (entry.expiresAt <= now) {
                entries.delete(key);
                return undefined;
            }
            entries.delete(key);
            entries.set(key, entry);
            return entry.value;
        },
        set(key, value, now = Date.now()) {
            for (const [entryKey, entry] of entries) {
                if (entry.expiresAt <= now) {
                    entries.delete(entryKey);
                }
            }
            if (!entries.has(key) && entries.size >= maxEntries) {
                entries.delete(entries.keys().next().value);
            }
            entries.set(key, { value, expiresAt: now + ttlMs });
        },
        size(now = Date.now()) {
            for (const [key, entry] of entries) {
                if (entry.expiresAt <= now) {
                    entries.delete(key);
                }
            }
            return entries.size;
        },
    };
}

module.exports = { createCache };
