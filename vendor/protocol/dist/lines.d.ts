/** Door 1's framing on a Node socket: one JSON-RPC message per line. Used by the engine's door and the socket client. */
import type { Socket } from "node:net";
import { type RpcMessage } from "./wire.ts";
export declare function readMessages(socket: Socket, onMessage: (m: RpcMessage) => void, onBadLine: (line: string) => void): void;
export declare function send(socket: Socket, message: RpcMessage): void;
