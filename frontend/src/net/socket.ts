// The one connection to the engine: JSON messages go to the store, binary frames to whoever listens.
import { decodeFrame, type Frame, type FrameHeader, type ServerMessage } from "../protocol";
import { setSender, useApp } from "../state/store";

type FrameListener = (frame: Frame) => void;
type MessageListener = (message: ServerMessage) => void;

const frameListeners = new Map<FrameHeader["kind"], Set<FrameListener>>();
const messageListeners = new Set<MessageListener>();
let socket: WebSocket | null = null;
let retry = 0;

export function onFrame(kind: FrameHeader["kind"], fn: FrameListener): () => void {
  if (!frameListeners.has(kind)) frameListeners.set(kind, new Set());
  frameListeners.get(kind)!.add(fn);
  return () => frameListeners.get(kind)!.delete(fn);
}

export function onMessage(fn: MessageListener): () => void {
  messageListeners.add(fn);
  return () => messageListeners.delete(fn);
}

export function send(message: object): void {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export function connect(): void {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${scheme}://${location.host}/ws`);
  socket.binaryType = "arraybuffer";
  socket.onopen = () => {
    retry = 0;
    useApp.getState().setConnected(true);
    send({ type: "hello" });
  };
  socket.onmessage = (event) => {
    if (typeof event.data === "string") {
      const message = JSON.parse(event.data) as ServerMessage;
      useApp.getState().receive(message);
      messageListeners.forEach((fn) => fn(message));
    } else {
      const frame = decodeFrame(event.data as ArrayBuffer);
      frameListeners.get(frame.header.kind)?.forEach((fn) => fn(frame));
    }
  };
  socket.onclose = () => {
    useApp.getState().setConnected(false);
    retry = Math.min(retry + 1, 6);
    setTimeout(connect, 250 * 2 ** retry);
  };
}

setSender(send);

/** Ask the engine to show a native file dialog; resolves with the chosen path, or null if cancelled. */
export function pick(purpose: "open" | "save" | "export" | "layers_dir", hint?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const off = onMessage((message) => {
      if (message.type === "picked" && message.purpose === purpose) {
        off();
        resolve(message.path);
      }
    });
    send({ type: "pick", purpose, hint });
  });
}

export type AssetInfo = { id: string; width: number; height: number; hasAlpha: boolean };

export async function uploadAsset(file: File): Promise<AssetInfo> {
  const response = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? `${file.name} could not be imported`);
  return body as AssetInfo;
}

/** Let the user choose an image file, upload it, and resolve with the stored asset (null if cancelled). */
export function chooseImage(): Promise<AssetInfo | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/tiff,image/webp,.tif,.tiff";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve(await uploadAsset(file));
      } catch (error) {
        useApp.getState().notify((error as Error).message, "error");
        resolve(null);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
