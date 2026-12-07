import type {Runtime} from "webextension-polyfill";
import browser from "webextension-polyfill";

import {trace_fn} from "../debug.js";
import {logErrorsFrom} from "../oops.js";
import {makeRandomString} from "../random.js";
import type {NanoPort, NanoService} from "./index.js";
import {
  NanoDisconnectedError,
  NanoTimeoutError,
  RemoteNanoError,
} from "./index.js";
import type {
  Envelope,
  NotifyEnvelope,
  RequestEnvelope,
  Response,
  ResponseEnvelope,
  Send,
} from "./proto.js";

let listener_count = 0;

/* c8 ignore next -- pathname is never set in tests */
const trace = trace_fn("nano_port", globalThis?.location?.pathname);

export class SvcRegistry {
  private services = new Map<string, NanoService<Send, Send>>();

  /** Are we listening for connections (regardless of whether any services
   * are registered yet)? */
  private listening = false;

  /** If listenEarly() was called, connections which arrive before their
   * service is registered are parked here (along with any messages received
   * on them) until register() is called. */
  private early_ports?: Map<string, Set<EarlyPort>>;

  private listener = (port: RTPort) => {
    const svc = this.services.get(port.name);
    if (svc) {
      this._accept(port, svc, []);
      return;
    }

    if (this.early_ports) {
      trace(`[listener] deferring connection for ${port.name}`);
      let ports = this.early_ports.get(port.name);
      if (!ports) {
        ports = new Set();
        this.early_ports.set(port.name, ports);
      }

      const early: EarlyPort = {
        port,
        backlog: [],
        onMessage: (msg: unknown) => early.backlog.push(msg),
        onDisconnect: () => ports.delete(early),
      };
      port.onMessage.addListener(early.onMessage);
      port.onDisconnect.addListener(early.onDisconnect);
      ports.add(early);
      return;
    }

    // Probably intended for another audience.
    trace(`[listener] ignored connection for ${port.name}`);
  };

  reset_testonly() {
    this.services.clear();
    this.early_ports = undefined;
    this.listening = false;
    browser.runtime.onConnect.removeListener(this.listener);
  }

  /** Start accepting connections right away, even before any services are
   * registered.  Connections (and messages sent on them) for services which
   * aren't registered yet are held until the service is registered.
   *
   * This must be called synchronously when a Chrome MV3 service worker starts:
   * if the worker was woken up by an incoming connection, Chrome only delivers
   * it to runtime.onConnect listeners which were added during the worker's
   * first turn of the event loop, but our services are registered later
   * (after async setup). */
  listenEarly() {
    if (!this.early_ports) this.early_ports = new Map();
    this._startListening();
  }

  register(name: string, svc: NanoService<Send, Send>) {
    /* c8 ignore next 3 -- not worth testing */
    if (this.services.has(name)) {
      throw new Error(`Service ${name} is already launched`);
    }

    trace("[listener] listening for service", name);
    this.services.set(name, svc);

    // Unless listenEarly() was called, we wait to start listening until the
    // first service is actually registered, because of Firefox bug
    // 1465514--listening for ANY connections and then dropping a connection
    // may result in other, unrelated connections getting spuriously dropped.
    this._startListening();

    const waiting = this.early_ports?.get(name);
    if (waiting) {
      this.early_ports!.delete(name);
      for (const early of waiting) {
        early.port.onMessage.removeListener(early.onMessage);
        early.port.onDisconnect.removeListener(early.onDisconnect);
        this._accept(early.port, svc, early.backlog);
      }
    }
  }

  private _startListening() {
    if (this.listening) return;
    this.listening = true;
    browser.runtime.onConnect.addListener(this.listener);
  }

  private _accept(
    port: RTPort,
    svc: NanoService<Send, Send>,
    backlog: unknown[],
  ) {
    ++listener_count;
    const nport = new Port<Send, Send>(`${port.name}<${listener_count}`, port);
    nport.onDisconnect = () => {
      if (svc.onDisconnect) svc.onDisconnect(nport);
    };
    nport.onRequest = msg => {
      if (svc.onRequest) return svc.onRequest(nport, msg);
      return not_implemented();
    };
    nport.onNotify = msg => {
      if (svc.onNotify) svc.onNotify(nport, msg);
      else if (svc.onRequest) svc.onRequest(nport, msg);
    };

    trace(`[listener] Accepted connection for ${port.name} as ${nport.name}`);
    if (svc.onConnect) svc.onConnect(nport);

    for (const msg of backlog) nport.receive(msg);
  }
}

type EarlyPort = {
  port: RTPort;
  backlog: unknown[];
  onMessage: (msg: unknown) => void;
  onDisconnect: () => void;
};

export const registry = new SvcRegistry();

export class Port<S extends Send, R extends Send> implements NanoPort<S, R> {
  /** Connect to a service.  If `keepaliveMs` is set, an empty message is sent
   * periodically to keep the other side alive (Chrome MV3 service workers are
   * stopped after ~30s without any events, which would drop the connection).
   * Keepalive messages are ignored by the receiving Port. */
  static connect<MM extends Send, PM extends Send>(
    name: string,
    options?: {keepaliveMs?: number},
  ): Port<MM, PM> {
    trace("connect", name);
    const port = new Port<MM, PM>(
      name,
      browser.runtime.connect(undefined, {name}),
    );
    if (options?.keepaliveMs) port._startKeepalive(options.keepaliveMs);
    return port;
  }

  readonly name: string;
  defaultTimeoutMS = 30000;

  onDisconnect?: (port: NanoPort<S, R>) => void;
  onRequest?: (msg: R) => Promise<S>;
  onNotify?: (msg: R) => void;

  private port: RTPort;
  private pending: Map<string, PendingMsg<R>> = new Map();
  private keepalive_id?: ReturnType<typeof setInterval>;

  constructor(name: string, port: RTPort) {
    this.name = name;
    this.port = port;

    this.port.onDisconnect.addListener(() => {
      this._trace("disconnected");
      this._stopKeepalive();
      this._flushPendingOnDisconnect();
      if (this.onDisconnect) this.onDisconnect(this);
    });

    this.port.onMessage.addListener(msg => this.receive(msg));

    this._trace("create");
  }

  /** Handle a message received from the other side.  Normally called only by
   * our own onMessage listener, but SvcRegistry also uses it to replay messages
   * which arrived before the service was registered. */
  receive(m: unknown) {
    this._trace("recv", m);
    if (typeof m !== "object" || m === null) return;
    const msg = m as Envelope<R>;

    if ("tag" in msg) {
      if ("request" in msg) {
        logErrorsFrom(() => this._handleRequest(msg));
      } else if ("response" in msg || "error" in msg) {
        this._handleResponse(msg);
      }
    } else if ("notify" in msg) {
      if (this.onNotify) this.onNotify(msg.notify as R);
      else {
        if (this.onRequest) this.onRequest(msg.notify as R);
      }
    }
    // Anything else (e.g. keepalive messages) is ignored.
  }

  disconnect() {
    this._trace("disconnect");
    this._stopKeepalive();
    this.port.disconnect();
    this._flushPendingOnDisconnect();
    if (this.onDisconnect) this.onDisconnect(this);
  }

  request(request: S, options?: {timeout_ms?: number}): Promise<R> {
    return new Promise((resolve, reject) => {
      let tag = makeRandomString(4);
      /* c8 ignore next -- tag collisions happen very rarely */
      while (this.pending.has(tag)) tag = makeRandomString(4);

      this._trace("send", {tag, request});
      try {
        this.port.postMessage({tag, request} as RequestEnvelope<S>);
      } catch (e) {
        // Force-disconnect the port because it's probably in an invalid
        // state, and the caller needs to recover.
        this.disconnect();
        throw e;
      }

      this.pending.set(tag, {
        resolve,
        reject,
        timeout_id: setTimeout(() => {
          this.pending.delete(tag);
          reject(new NanoTimeoutError(this.name, request, tag));
        }, options?.timeout_ms ?? this.defaultTimeoutMS),
      });
    });
  }

  notify(notify: S) {
    try {
      this._trace("send", {notify});
      this.port.postMessage({notify} as NotifyEnvelope<S>);
    } catch (e) {
      // Force-disconnect the port because it's probably in an invalid
      // state, and the caller needs to recover.
      this.disconnect();

      // We swallow the exception here because the caller isn't expecting
      // a response--so the notification need not actually be sent.
    }
  }

  /* c8 ignore start -- keepalive is only used by live UI connections */
  private _startKeepalive(ms: number) {
    this.keepalive_id = setInterval(() => {
      try {
        this.port.postMessage({keepalive: true});
      } catch (e) {
        // The port is probably dead; we'll get (or have gotten) an
        // onDisconnect event, which stops the keepalive.
        this._stopKeepalive();
      }
    }, ms);
  }
  /* c8 ignore stop */

  private _stopKeepalive() {
    if (this.keepalive_id === undefined) return;
    clearInterval(this.keepalive_id);
    this.keepalive_id = undefined;
  }

  private _flushPendingOnDisconnect() {
    for (const [tag, pending] of this.pending) {
      this._trace("flush on disconnect", tag);
      pending.reject(new NanoDisconnectedError(this.name, tag));
      clearTimeout(pending.timeout_id);
    }
    this.pending.clear();
  }

  private async _handleRequest(msg: RequestEnvelope<R>) {
    let res: Response<S>;

    try {
      if (!this.onRequest) await not_implemented();
      res = {response: await this.onRequest!(msg.request as R)};
    } catch (e) {
      let data: Send;
      try {
        data = JSON.parse(JSON.stringify(e));
      } catch (ee) {
        data = `${e}`;
      }

      if (e instanceof Error) {
        res = {
          error: {
            name: e.name,
            message: e.message,
            stack: e.stack,
            data,
          },
        };
      } else if (e instanceof Object) {
        res = {error: {name: e.constructor.name, data}};
      } else {
        res = {error: {name: "", data}};
      }
    }

    const resmsg: ResponseEnvelope<S> = {tag: msg.tag, ...res};

    try {
      this._trace("send", resmsg);
      this.port.postMessage(resmsg);
    } catch (e) {
      // If the other side becomes disconnected before we can send the
      // reply, just drop it.  We should get a disconnection event later.
      this._trace("dropped reply to request:", msg, "error:", e);
    }
  }

  private _handleResponse(msg: ResponseEnvelope<R>) {
    const handler = this.pending.get(msg.tag);
    if (!handler) return;

    clearTimeout(handler.timeout_id);
    if ("response" in msg) {
      handler.resolve(msg.response);
    } else {
      handler.reject(new RemoteNanoError(msg.error));
    }
  }

  private _trace(...args: any[]) {
    trace(`[${this.name}]`, ...args);
  }
}

type PendingMsg<M extends Send> = {
  resolve: (msg: M) => void;
  reject: (err: Error) => void;
  timeout_id: ReturnType<typeof setTimeout>;
};

type RTPort = Runtime.Port;

function not_implemented(): Promise<any> {
  const e = new Error("No request handler defined");
  e.name = "NotImplemented";
  return Promise.reject(e);
}
