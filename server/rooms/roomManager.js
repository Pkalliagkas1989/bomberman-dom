import { GameRoom } from "./gameRoom.js";

export class RoomManager {
  constructor({ now, roomOptions = {} } = {}) {
    this.now = now;
    this.roomOptions = roomOptions;
    this.rooms = new Map();
  }

  getRoom(roomId = "main") {
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new GameRoom({
        roomId,
        now: this.now,
        ...this.roomOptions
      }));
    }

    return this.rooms.get(roomId);
  }
}
