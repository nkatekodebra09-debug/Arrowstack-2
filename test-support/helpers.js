function listen(app) {
    return new Promise(resolve => {
        const server = app.listen(0, () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function closeServer(server) {
    return new Promise(resolve => {
        server.close(resolve);
        if (typeof server.closeAllConnections === 'function') {
            server.closeAllConnections();
        }
    });
}

module.exports = { listen, closeServer };
