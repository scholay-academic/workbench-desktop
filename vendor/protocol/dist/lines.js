import { LineDecoder } from "./wire.js";
export function readMessages(socket, onMessage, onBadLine) {
    const decoder = new LineDecoder(onMessage, onBadLine);
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => decoder.push(chunk));
}
export function send(socket, message) {
    if (!socket.destroyed)
        socket.write(JSON.stringify(message) + "\n");
}
