// Uygulama açıkken ekranların anında yenilenmesi için Server-Sent Events.
export function createSse() {
  const clients = new Set();
  const ping = setInterval(() => {
    for (const c of clients) c.res.write(': ping\n\n');
  }, 25000);
  ping.unref();

  return {
    add(res, device) {
      const c = { res, deviceId: device.id, role: device.role, parentId: device.parent_id };
      clients.add(c);
      return () => clients.delete(c);
    },
    send(data, filter = () => true) {
      const line = `data: ${JSON.stringify(data)}\n\n`;
      for (const c of clients) if (filter(c)) c.res.write(line);
    },
    get size() {
      return clients.size;
    },
  };
}
