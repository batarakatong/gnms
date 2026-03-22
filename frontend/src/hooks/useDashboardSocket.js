import { useEffect } from "react";

import { buildWebSocketUrl } from "../services/api";

export function useDashboardSocket(token, onMessage) {
  useEffect(() => {
    if (!token) {
      return undefined;
    }
    const socket = new WebSocket(buildWebSocketUrl(token));
    socket.onmessage = (event) => {
      try {
        onMessage(JSON.parse(event.data));
      } catch {
        return;
      }
    };
    const interval = window.setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send("ping");
      }
    }, 15000);
    return () => {
      window.clearInterval(interval);
      socket.close();
    };
  }, [onMessage, token]);
}
