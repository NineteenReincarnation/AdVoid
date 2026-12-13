// No extension data or privileged APIs in the page's JS world.
(() => {
  const original = window.open;
  const signal = "advoid:check-popup";
  const dispatch = document.dispatchEvent.bind(document);
  const EventType = CustomEvent;
  const parse = URL;
  window.open = new Proxy(original, {
    apply(target, receiver, args) {
      const [url, name] = args;
      if (typeof url === "string" && url && (!name || name === "_blank")) {
        try {
          const parsed = new parse(url, document.baseURI);
          if (
            /^https?:$/.test(parsed.protocol) &&
            !dispatch(
              new EventType(signal, {
                detail: parsed.hostname,
                cancelable: true,
              }),
            )
          )
            return null;
        } catch {}
      }
      return Reflect.apply(target, receiver, args);
    },
  });
})();
