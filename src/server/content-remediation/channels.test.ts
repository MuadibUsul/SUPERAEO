import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { getConfiguredChannels, publishApprovedContent, verifyPublishedContent } from "./channels";

const wordpress = {
  baseUrl: "https://blog.example.com/cms",
  username: "author",
  applicationPassword: "application-password",
};
const discourse = {
  baseUrl: "https://forum.example.com",
  apiUsername: "publisher",
  apiKey: "discourse-key",
  categoryId: 12,
};
const post = {
  projectId: "project-1",
  itemId: "item-1",
  title: "Visibility study",
  body: "<script>Raw HTML</script>\n\nSecond paragraph",
  targetUrl: "https://subject.example.com/study?a=1&b=2",
};
const sources = [
  { label: "<strong>[Study]</strong>", url: "https://research.example.org/report?lang=zh&v=1#methods" },
  { label: "Duplicate source", url: "https://research.example.org/report?lang=zh&v=1#summary" },
  { label: "Duplicate target", url: `${post.targetUrl}#methods` },
  { label: "HTTP source", url: "http://research.example.org/report" },
  { label: "Private source", url: "https://127.0.0.1/report" },
  ...Array.from({ length: 7 }, (_, index) => ({ label: `Source ${index + 2}`, url: `https://research.example.org/${index + 2}` })),
] as const;

function configure(t: TestContext) {
  const previous = process.env.CONTENT_PUBLISH_DESTINATIONS;
  process.env.CONTENT_PUBLISH_DESTINATIONS = JSON.stringify({
    "project-1": { wordpress, discourse },
    "project-2": { wordpress: { ...wordpress, baseUrl: "http://blog.example.com" } },
  });
  t.after(() => {
    if (previous === undefined) delete process.env.CONTENT_PUBLISH_DESTINATIONS;
    else process.env.CONTENT_PUBLISH_DESTINATIONS = previous;
  });
}

test("destinations are configured per project and only accept HTTPS", (t) => {
  configure(t);
  assert.deepEqual(getConfiguredChannels("project-1"), { wordpress: true, discourse: true });
  assert.deepEqual(getConfiguredChannels("project-2"), { wordpress: false, discourse: false });
  assert.deepEqual(getConfiguredChannels("constructor"), { wordpress: false, discourse: false });
});

test("WordPress publishes escaped text and verifies the rendered target link", async (t) => {
  configure(t);
  const assertSafeUrl = t.mock.fn(async (url: string) => new URL(url));
  const transport = {
    assertSafeUrl,
    fetch: async (url: URL | RequestInfo, init?: RequestInit) => {
      assert.equal(String(url), "https://blog.example.com/cms/wp-json/wp/v2/posts");
      assert.equal(init?.redirect, "manual");
      assert.equal(new Headers(init?.headers).get("authorization"), "Basic " + Buffer.from("author:application-password").toString("base64"));
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.status, "publish");
      assert.match(payload.content, /&lt;script&gt;/);
      assert.match(payload.content, /href="https:\/\/subject.example.com\/study\?a=1&amp;b=2"/);
      assert.match(payload.content, /<ul><li><a href="https:\/\/research.example.org\/report\?lang=zh&amp;v=1#methods">&lt;strong&gt;&#91;Study&#93;&lt;\/strong&gt;<\/a><\/li>/);
      assert.equal((payload.content.match(/<li>/g) ?? []).length, 6);
      assert.doesNotMatch(payload.content, /Duplicate|Private source|HTTP source|Source 7/);
      return Response.json({
        id: 27, status: "publish", link: "https://blog.example.com/cms/study/",
        content: { rendered: payload.content },
      }, { status: 201 });
    },
  };
  assert.deepEqual(await publishApprovedContent({ ...post, channel: "wordpress", sources }, transport), {
    externalId: "27", url: "https://blog.example.com/cms/study/", backlink: "present",
  });
  assert.equal(assertSafeUrl.mock.callCount(), 1);
  assert.deepEqual(assertSafeUrl.mock.calls[0].arguments, ["https://blog.example.com/cms/wp-json/wp/v2/posts"]);
});

test("Discourse publishes one approved topic and rechecks the public post without credentials", async (t) => {
  configure(t);
  const transport = {
    assertSafeUrl: async (url: string) => new URL(url),
    fetch: async (url: URL | RequestInfo, init?: RequestInit) => {
      if (init?.method === "POST") {
        assert.equal(String(url), "https://forum.example.com/posts.json");
        assert.equal(new Headers(init?.headers).get("api-key"), "discourse-key");
        const payload = JSON.parse(String(init.body));
        assert.equal(payload.category, 12);
        assert.match(payload.raw, /&lt;script&gt;/);
        assert.ok(payload.raw.includes("- [&lt;strong&gt;&#91;Study&#93;&lt;/strong&gt;](<https://research.example.org/report?lang=zh&v=1#methods>)"));
        assert.equal((payload.raw.match(/^- \[/gm) ?? []).length, 6);
        assert.doesNotMatch(payload.raw, /Duplicate|Private source|HTTP source|Source 7/);
        assert.equal(payload.external_id, post.itemId);
        return Response.json({ id: 330, topic_id: 29, cooked: "<p>A public post</p>" }, { status: 200 });
      }
      assert.equal(String(url), "https://forum.example.com/posts/330.json");
      assert.equal(new Headers(init?.headers).has("api-key"), false);
      return Response.json({ id: 330, topic_id: 29, cooked: `<p><a href="${post.targetUrl}">Source</a></p>` });
    },
  };
  assert.deepEqual(await publishApprovedContent({ ...post, channel: "discourse", sources }, transport), {
    externalId: "330", url: "https://forum.example.com/t/29", backlink: "absent",
  });
  const input = { ...post, channel: "discourse", externalId: "330" } as const;
  assert.equal(await verifyPublishedContent({ ...input, publicationUrl: "https://forum.example.com/t/29" }, transport), "present");
  assert.equal(await verifyPublishedContent({ ...input, publicationUrl: "https://forum.example.com/t/30" }, transport), "unknown");
  assert.equal(await verifyPublishedContent({ ...input, publicationUrl: "https://another.example.com/t/29" }, transport), "unknown");
});

test("an ambiguous remote outcome cannot be handled as a normal publish rejection", async (t) => {
  configure(t);
  const transport = {
    assertSafeUrl: async (url: string) => new URL(url),
    fetch: async () => Response.json({}, { status: 502 }),
  };
  await assert.rejects(publishApprovedContent({ ...post, channel: "wordpress" }, transport), { outcome: "unknown" });
  await assert.rejects(publishApprovedContent({ ...post, projectId: "other", channel: "wordpress" }, transport), { outcome: "rejected" });
  await assert.rejects(publishApprovedContent({ ...post, channel: "wordpress" }, {
    ...transport,
    fetch: async () => Response.json({}, { status: 403 }),
  }), { outcome: "rejected" });
});

test("credentials stay on the configured endpoint when it returns a redirect", async (t) => {
  configure(t);
  const fetch = t.mock.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
    assert.equal(new URL(String(url)).hostname, "blog.example.com");
    assert.equal(init?.redirect, "manual");
    return Response.redirect("https://another.example.com/redirected", 307);
  });
  await assert.rejects(publishApprovedContent({ ...post, channel: "wordpress" }, {
    assertSafeUrl: async (url) => new URL(url),
    fetch,
  }), { outcome: "unknown" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("a failed destination safety check sends no request", async (t) => {
  configure(t);
  const fetch = t.mock.fn(async () => Response.json({}));
  await assert.rejects(publishApprovedContent({ ...post, channel: "discourse" }, {
    assertSafeUrl: async () => { throw new Error("unsafe_address"); },
    fetch,
  }), { outcome: "rejected" });
  assert.equal(fetch.mock.callCount(), 0);
});
