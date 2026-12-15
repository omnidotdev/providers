import { describe, expect, test } from "bun:test";

import { isLocalHostname, isPublicAddress } from "./addresses";

describe("isPublicAddress", () => {
  test.each([
    // this network, private, loopback
    "0.0.0.0",
    "10.0.0.1",
    "10.1.2.3",
    "10.96.0.1",
    "10.255.255.255",
    "127.0.0.1",
    "127.255.255.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    // carrier-grade NAT, both ends
    "100.64.0.1",
    "100.100.100.200",
    "100.127.255.255",
    // link-local, cloud metadata, a cloud host's platform endpoint
    "169.254.0.1",
    "169.254.169.254",
    "168.63.129.16",
    // protocol assignments, documentation, benchmarking, retired relays
    "192.0.0.192",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.9",
    // multicast, reserved, broadcast
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
  ])("refuses IPv4 %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  test.each([
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    // the edges just outside private ranges
    "172.15.255.255",
    "172.32.0.1",
    "100.63.255.255",
    "100.128.0.1",
    "169.253.255.255",
    "168.63.129.17",
  ])("allows IPv4 %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  test.each([
    "::",
    "::1",
    "fc00::1",
    "fd12:3456::1",
    "fd00:ec2::254",
    "fe80::1",
    "fec0::1",
    "ff02::1",
    "100::1",
    // documentation
    "2001:db8::1",
    "3fff::1",
    // IETF protocol assignments and Teredo
    "2001:0:4136:e378::1",
    "2001:2::1",
    // 6to4, whatever it wraps
    "2002:a00:1::",
    "2002:a00:1::1",
    "2002:808:808::1",
    // NAT64 local use
    "64:ff9b:1::a00:1",
  ])("refuses IPv6 %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  test.each([
    // IPv4-mapped, dotted and hex
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "::ffff:192.168.0.1",
    "::ffff:100.64.0.1",
    "::ffff:169.254.169.254",
    "::ffff:a9fe:a9fe",
    // IPv4-compatible (deprecated), even around a public address
    "::127.0.0.1",
    "::8.8.8.8",
    // NAT64 well-known prefix around a private address
    "64:ff9b::a00:1",
    "64:ff9b::7f00:1",
    "64:ff9b::169.254.169.254",
    "64:ff9b::6440:1",
  ])("refuses IPv4 wrapped in IPv6 %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  test.each([
    "2606:4700::6810:84e5",
    "2606:4700:4700::1111",
    "2a00:1450:4001:80b::200e",
    "2001:4860:4860::8888",
    // a public IPv4 address reached through mapping or NAT64 is still public
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
  ])("allows IPv6 %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  test.each([
    "fe80::1%eth0",
    "2606:4700::1%eth0",
    "[::1]",
    "[2606:4700::1]",
    "localhost",
    "not-an-ip",
    "",
    "1.2.3",
    "::g",
    "1::2::3",
  ])("refuses zone ids and anything that is not an address: %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe("isLocalHostname", () => {
  test.each([
    "localhost",
    "metadata",
    "intranet",
    "blink-api",
    "app.localhost",
    "printer.local",
    "api.default.svc.cluster.local",
    "api.default.svc",
    "db.internal",
    "metadata.google.internal",
    "router.lan",
    "nas.home",
    "nas.home.arpa",
    "1.0.0.10.in-addr.arpa",
    "box.localdomain",
    "wiki.corp",
    "app.private",
    "x.invalid",
    "kubernetes.default",
    "metadata.goog",
    "computemetadata.metadata.goog",
    "",
  ])("refuses %s", (host) => {
    expect(isLocalHostname(host)).toBe(true);
  });

  test.each([
    "links.example.com",
    "juno.fm",
    "www.juno.example",
    "about.goog",
    "notmetadata.goog",
  ])("allows %s", (host) => {
    expect(isLocalHostname(host)).toBe(false);
  });
});
