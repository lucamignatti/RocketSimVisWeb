class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
        if (Array.isArray(x)) {
            this.x = x[0] || 0;
            this.y = x[1] || 0;
            this.z = x[2] || 0;
        } else {
            this.x = x;
            this.y = y;
            this.z = z;
        }
    }

    clone() {
        return new Vector3(this.x, this.y, this.z);
    }

    length() {
        return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    }

    lengthSq() {
        return this.x * this.x + this.y * this.y + this.z * this.z;
    }

    normalize() {
        const len = this.length();
        if (len > 0) {
            return new Vector3(this.x / len, this.y / len, this.z / len);
        }
        return new Vector3(0, 0, 0);
    }

    safeNormalize() {
        const len = this.length();
        return len > 0 ? this.scale(1 / len) : new Vector3(0, 0, 0);
    }

    sub(other) {
        return new Vector3(this.x - other.x, this.y - other.y, this.z - other.z);
    }

    add(other) {
        return new Vector3(this.x + other.x, this.y + other.y, this.z + other.z);
    }

    scale(s) {
        return new Vector3(this.x * s, this.y * s, this.z * s);
    }

    mul(other) {
        return new Vector3(this.x * other.x, this.y * other.y, this.z * other.z);
    }

    cross(other) {
        return new Vector3(
            this.y * other.z - this.z * other.y,
            this.z * other.x - this.x * other.z,
            this.x * other.y - this.y * other.x
        );
    }

    dot(other) {
        return this.x * other.x + this.y * other.y + this.z * other.z;
    }

    toThree() {
        return new THREE.Vector3(-this.x, this.z, -this.y);
    }
}

class PhysState {
    constructor() {
        this.prevPos = new Vector3(0, 0, 0);
        this.nextPos = new Vector3(0, 0, 0);
        this.prevForward = new Vector3(1, 0, 0);
        this.nextForward = new Vector3(1, 0, 0);
        this.prevUp = new Vector3(0, 0, 1);
        this.nextUp = new Vector3(0, 0, 1);
        this.prevVel = new Vector3();
        this.nextVel = new Vector3();
        this.angVel = new Vector3();
        this.hasRot = false;
    }

    rotateWithAngVel(deltaTime) {
        const angVelLen = this.angVel.length();
        if (angVelLen > 1e-6) {
            const angle = angVelLen * deltaTime;
            const axis = this.angVel.scale(1.0 / angVelLen);
            
            const cosAngle = Math.cos(angle);
            const sinAngle = Math.sin(angle);
            const oneMinusCos = 1.0 - cosAngle;
            
            const axisDotFwd = axis.dot(this.nextForward);
            const axisCrossFwd = axis.cross(this.nextForward);
            this.nextForward = new Vector3(
                this.nextForward.x * cosAngle + axisCrossFwd.x * sinAngle + axis.x * axisDotFwd * oneMinusCos,
                this.nextForward.y * cosAngle + axisCrossFwd.y * sinAngle + axis.y * axisDotFwd * oneMinusCos,
                this.nextForward.z * cosAngle + axisCrossFwd.z * sinAngle + axis.z * axisDotFwd * oneMinusCos
            );
            
            const axisDotUp = axis.dot(this.nextUp);
            const axisCrossUp = axis.cross(this.nextUp);
            this.nextUp = new Vector3(
                this.nextUp.x * cosAngle + axisCrossUp.x * sinAngle + axis.x * axisDotUp * oneMinusCos,
                this.nextUp.y * cosAngle + axisCrossUp.y * sinAngle + axis.y * axisDotUp * oneMinusCos,
                this.nextUp.z * cosAngle + axisCrossUp.z * sinAngle + axis.z * axisDotUp * oneMinusCos
            );
            
            this.nextForward = this.nextForward.normalize();
            this.nextUp = this.nextUp.normalize();
        }
    }

    readFromJson(j, interval, isBall = false) {
        this.prevPos = this.nextPos.clone();
        this.nextPos = new Vector3(j.pos);

        this.prevVel = this.nextVel.clone();
        this.nextVel = new Vector3(j.vel);
        this.angVel = new Vector3(j.ang_vel);

        if (!isBall && j.forward) {
            this.prevForward = this.nextForward.clone();
            this.prevUp = this.nextUp.clone();
            this.nextForward = new Vector3(j.forward);
            this.nextUp = new Vector3(j.up);
            this.hasRot = true;
        } else {
            this.prevForward = this.nextForward.clone();
            this.prevUp = this.nextUp.clone();
            if (this.hasRot || isBall) {
                this.rotateWithAngVel(interval);
            } else {
                this.nextForward = new Vector3(1, 0, 0);
                this.nextUp = new Vector3(0, 0, 1);
                this.hasRot = true;
            }
        }
    }

    isTeleporting() {
        const TELEPORT_DIST_THRESH = 6000 * 0.15;
        return this.prevPos.sub(this.nextPos).lengthSq() >= TELEPORT_DIST_THRESH * TELEPORT_DIST_THRESH;
    }

    getPos(interpRatio) {
        if (!this.isTeleporting()) {
            return this.prevPos.add(this.nextPos.sub(this.prevPos).scale(interpRatio));
        }
        return this.prevPos;
    }

    getVel(interpRatio) {
        if (!this.isTeleporting()) {
            return this.prevVel.add(this.nextVel.sub(this.prevVel).scale(interpRatio));
        }
        return this.prevVel;
    }

    getForward(interpRatio) {
        if (!this.isTeleporting()) {
            return this.prevForward.add(this.nextForward.sub(this.prevForward).scale(interpRatio)).normalize();
        }
        return this.prevForward;
    }

    getUp(interpRatio) {
        if (!this.isTeleporting()) {
            return this.prevUp.add(this.nextUp.sub(this.prevUp).scale(interpRatio)).normalize();
        }
        return this.prevUp;
    }
}

class CarState {
    constructor() {
        this.teamNum = 0;
        this.phys = new PhysState();
        this.boostAmount = 0;
        this.isBoosting = false;
        this.onGround = false;
        this.isDemoed = false;
    }

    readFromJson(j) {
        this.teamNum = j.team_num;
        this.phys.readFromJson(j.phys);
        this.isBoosting = j.boost_amount < this.boostAmount;
        this.boostAmount = j.boost_amount;
        this.onGround = j.on_ground;
        this.isDemoed = j.is_demoed;
    }
}

class GameState {
    constructor() {
        this.ballState = new PhysState();
        this.ballState.nextPos = new Vector3(0, 0, 0);
        this.carStates = [];
        this.recvTime = -1;
        this.recvInterval = -1;
        this.boostPadLocations = [
            new Vector3(0, -4240, 70), new Vector3(-1792, -4184, 70), new Vector3(1792, -4184, 70),
            new Vector3(-3072, -4096, 73), new Vector3(3072, -4096, 73),
            new Vector3(-940, -3308, 70), new Vector3(940, -3308, 70), new Vector3(0, -2816, 70),
            new Vector3(-3584, -2484, 70), new Vector3(3584, -2484, 70),
            new Vector3(-1788, -2300, 70), new Vector3(1788, -2300, 70),
            new Vector3(-2048, -1036, 70), new Vector3(0, -1024, 70), new Vector3(2048, -1036, 70),
            new Vector3(-3584, 0, 73), new Vector3(-1024, 0, 70), new Vector3(1024, 0, 70), new Vector3(3584, 0, 73),
            new Vector3(-2048, 1036, 70), new Vector3(0, 1024, 70), new Vector3(2048, 1036, 70),
            new Vector3(-1788, 2300, 70), new Vector3(1788, 2300, 70),
            new Vector3(-3584, 2484, 70), new Vector3(3584, 2484, 70),
            new Vector3(0, 2816, 70), new Vector3(-940, 3310, 70), new Vector3(940, 3308, 70),
            new Vector3(-3072, 4096, 73), new Vector3(3072, 4096, 73),
            new Vector3(-1792, 4184, 70), new Vector3(1792, 4184, 70), new Vector3(0, 4240, 70)
        ];
        this.boostPadStates = null;
    }

    readFromJson(j, interval) {
        this.ballState.readFromJson(j.ball_phys, interval, true);

        const jCars = j.cars;
        if (this.carStates.length !== jCars.length) {
            this.carStates = [];
            for (const jCar of jCars) {
                const carState = new CarState();
                carState.readFromJson(jCar);
                this.carStates.push(carState);
            }
        } else {
            for (let i = 0; i < this.carStates.length; i++) {
                this.carStates[i].readFromJson(jCars[i]);
            }
        }

        if (j.boost_pad_locations) {
            this.boostPadLocations = j.boost_pad_locations.map(pos => new Vector3(pos));
        }

        if (j.boost_pad_states) {
            this.boostPadStates = j.boost_pad_states;
            if (this.boostPadStates.length !== this.boostPadLocations.length) {
                console.error("Boost pad states length does not match locations");
            }
        }
    }
}