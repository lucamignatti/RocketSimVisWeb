class SocketListener {
    constructor(onStateUpdate) {
        this.onStateUpdate = onStateUpdate;
        this.ws = null;
        this.connected = false;
        this.lastRecvTime = 0;
        this.timeoutId = null;
        this.dataTimeout = 5; // seconds
    }

    connect(port = 9274) {
        this.ws = new WebSocket(`ws://localhost:${port}`);
        this.ws.onopen = () => {
            console.log(`WebSocket opened to ws://localhost:${port}`);
            // Do not set connected to true here
        };
        this.ws.onmessage = (event) => {
            try {
                const j = JSON.parse(event.data);
                const now = Date.now() / 1000;
                const interval = now - this.lastRecvTime;
                this.lastRecvTime = now;
                // Set connected to true when data is received
                this.connected = true;
                // Reset the timeout on data receipt
                this.resetTimeout();
                this.onStateUpdate(j, now, interval);
            } catch (err) {
                console.error("Error parsing message:", err);
                this.connected = false;
                this.resetTimeout();
            }
        };
        this.ws.onclose = () => {
            console.log("WebSocket closed. Attempting to reconnect...");
            this.connected = false;
            clearTimeout(this.timeoutId);
            setTimeout(() => this.connect(port), 1000);
        };
        this.ws.onerror = (err) => {
            console.error("WebSocket error:", err);
            this.connected = false;
            clearTimeout(this.timeoutId);
            setTimeout(() => this.connect(port), 1000);
        };
    }

    resetTimeout() {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
        }
        this.timeoutId = setTimeout(() => {
            this.connected = false;
        }, this.dataTimeout * 1000);
    }
}