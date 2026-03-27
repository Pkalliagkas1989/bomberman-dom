import { GameRoom } from "./gameRoom.js";

export class RoomManager {
  constructor({ now } = {}) {
    this.now = now;
    this.rooms = new Map();
  }

  getRoom(roomId = "main") {
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new GameRoom({ roomId, now: this.now }));
    }

    return this.rooms.get(roomId);
  }
}
