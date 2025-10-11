class RibbonPoint {
    constructor(pos, vel) {
        this.pos = pos.clone();
        this.vel = vel.clone();
        this.timeActive = 0;
        this.connected = true;
    }
}

class RibbonEmitter {
    constructor() {
        this.points = [];
        this.timeSinceEmit = 0;
        this.timeSinceLastBoost = 0;
    }

    update(canEmit, emitDelay, emitPos, emitVel, lifetime, deltaTime) {
        this.timeSinceEmit += deltaTime;
        this.timeSinceLastBoost += deltaTime;

        // Clear points if not boosting for too long
        if (!canEmit && this.timeSinceLastBoost > lifetime) {
            this.points = [];
            this.timeSinceEmit = 0;
        }

        // Emit multiple points if deltaTime is large
        if (canEmit) {
            this.timeSinceLastBoost = 0;
            while (this.timeSinceEmit >= emitDelay) {
                this.timeSinceEmit -= emitDelay;
                this.points.unshift(new RibbonPoint(emitPos, emitVel));
                if (this.points.length > 1) {
                    this.points[1].connected = true;
                }
            }
        } else if (this.points.length > 0) {
            this.points[0].connected = false;
        }

        // Update all points
        for (let point of this.points) {
            point.pos = point.pos.add(point.vel.scale(deltaTime));
            point.timeActive += deltaTime;
        }

        // Remove dead points
        while (this.points.length > 0 && this.points[this.points.length - 1].timeActive > lifetime) {
            this.points.pop();
        }

        // Limit total points to prevent performance issues
        while (this.points.length > 100) {
            this.points.pop();
        }
    }

    clear() {
        this.points = [];
        this.timeSinceEmit = 0;
        this.timeSinceLastBoost = 0;
    }
}