import { WebSocket } from "ws";

export function sleep(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export function createSocketClient(url) {
  const socket = new WebSocket(url);
  const messages = [];
  const history = [];
  const waiters = [];

  function drainWaiters() {
    for (let waiterIndex = 0; waiterIndex < waiters.length; waiterIndex += 1) {
      const waiter = waiters[waiterIndex];
      const messageIndex = messages.findIndex(waiter.predicate);
      if (messageIndex === -1) {
        continue;
      }

      const [message] = messages.splice(messageIndex, 1);
      waiters.splice(waiterIndex, 1);
      waiter.resolve(message);
      waiterIndex -= 1;
    }
  }

  socket.on("message", rawMessage => {
    const message = JSON.parse(String(rawMessage));
    history.push(message);
    messages.push(message);
    drainWaiters();
  });

  return {
    socket,
    messages,
    history,
    waitForOpen() {
      return new Promise((resolve, reject) => {
        if (socket.readyState === WebSocket.OPEN) {
          resolve();
          return;
        }

        const handleOpen = () => {
          socket.removeEventListener("error", handleError);
          resolve();
        };
        const handleError = error => {
          socket.removeEventListener("open", handleOpen);
          reject(error);
        };

        socket.addEventListener("open", handleOpen, { once: true });
        socket.addEventListener("error", handleError, { once: true });
      });
    },
    waitFor(predicate, timeoutMs = 3000) {
      const existingIndex = messages.findIndex(predicate);
      if (existingIndex >= 0) {
        const [message] = messages.splice(existingIndex, 1);
        return Promise.resolve(message);
      }

      return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          const waiterIndex = waiters.findIndex(waiter => waiter.resolve === wrappedResolve);
          if (waiterIndex >= 0) {
            waiters.splice(waiterIndex, 1);
          }
          reject(new Error("Timed out waiting for socket message."));
        }, timeoutMs);

        function wrappedResolve(message) {
          clearTimeout(timeoutId);
          resolve(message);
        }

        waiters.push({
          predicate,
          resolve: wrappedResolve
        });
      });
    },
    send(message) {
      socket.send(JSON.stringify(message));
    },
    close() {
      return new Promise(resolve => {
        if (socket.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }

        socket.addEventListener("close", () => resolve(), { once: true });
        socket.close(1000, "test complete");
      });
    }
  };
}
