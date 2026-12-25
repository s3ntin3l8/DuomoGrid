/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { Tag } from "../../web/src/ui/Tag";
import { mount } from "./ui-mount";

describe("Tag", () => {
  it("carries its tone as a class", async () => {
    const host = await mount(
      <>
        <Tag>Open</Tag>
        <Tag tone="warn">Check first</Tag>
      </>,
    );
    const [neutral, warn] = host.querySelectorAll("span");
    expect(neutral!.className).toBe("ui-tag ui-tag-neutral");
    expect(warn!.className).toBe("ui-tag ui-tag-warn");
  });
});
