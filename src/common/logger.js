function log(level, event, fields = {}) {
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        event,
        ...fields,
    };

    const output = JSON.stringify(entry);
    if (level === 'error') {
        console.error(output);
    } else {
        console.log(output);
    }
}

module.exports = { log };
