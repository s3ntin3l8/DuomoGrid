// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddListing } from "../../web/src/AddListing";
import { newExternalId } from "../../web/src/addModel";
import { ApiError, type NewListing } from "../../web/src/api";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let saved: NewListing[];
let refusal: Error | null;

beforeEach(async () => {
  saved = [];
  refusal = null;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => {
    root.render(
      <AddListing
        open
        onOpenChange={() => {}}
        onAdd={async (body) => {
          saved.push(body);
          if (refusal) throw refusal;
        }}
      />,
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const control = (name: string) => document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;

function type(name: string, value: string) {
  const element = control(name);
  const select = element instanceof HTMLSelectElement;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  act(() => {
    setter.call(element, value);
    element.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
  });
}

const press = (text: string) =>
  act(async () => {
    [...document.querySelectorAll("button")].find((button) => button.textContent === text)!.click();
  });
const invalid = () => [...document.querySelectorAll("[aria-invalid=true]")].map((element) => element.getAttribute("name"));

function fill() {
  type("propertyType", "house");
  type("title", "Private sale");
  type("price", "350,000");
  type("city", "Darmstadt");
}

describe("the form of a listing added by hand", () => {
  it("asks for type, title, price and town, and focuses the first that is missing", async () => {
    await press("Save listing");
    expect(invalid()).toEqual(["propertyType", "title", "price", "city"]);
    expect(document.activeElement).toBe(control("propertyType"));
    expect(document.body.textContent).toContain("This is needed.");
    expect(saved).toEqual([]);
  });

  it("saves with only the required fields, under an id of its own", async () => {
    fill();
    await press("Save listing");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ source: "manual", sourceUrl: "", offer: "buy", propertyType: "house", priceEur: 350000, city: "Darmstadt" });
    expect(saved[0]!.externalId.length).toBeGreaterThan(8);
    expect(saved[0]!.rooms).toBeUndefined();
  });

  it("sends a rental's cold rent and the link", async () => {
    await press("Rent");
    fill();
    type("price", "900");
    type("link", "https://example.test/flat");
    await press("Save listing");
    expect(saved[0]).toMatchObject({ offer: "rent", priceEur: 900, sourceUrl: "https://example.test/flat" });
  });

  it("refuses an optional field it cannot read", async () => {
    fill();
    type("price", "0");
    type("postalCode", "123");
    type("yearBuilt", "90");
    type("link", "javascript:alert(1)");
    await press("Save listing");
    expect(invalid()).toEqual(["price", "postalCode", "yearBuilt", "link"]);
    expect(saved).toEqual([]);
  });

  it("refuses words where a number belongs", async () => {
    fill();
    type("price", "on request");
    type("yearBuilt", "old");
    await press("Save listing");
    expect(invalid()).toEqual(["price", "yearBuilt"]);
  });

  it("sends the optional fields once they can be read", async () => {
    fill();
    type("postalCode", "64283");
    type("street", "Waldweg 2");
    type("livingArea", "120");
    type("plotArea", "400");
    type("rooms", "4.5");
    type("yearBuilt", "1990");
    await press("Save listing");
    expect(saved[0]).toMatchObject({ postalCode: "64283", street: "Waldweg 2", livingAreaM2: 120, plotAreaM2: 400, rooms: 4.5, yearBuilt: 1990 });
  });

  it("reads a year written with a thousands separator as a whole year", async () => {
    fill();
    type("yearBuilt", "1.990");
    await press("Save listing");
    expect(saved[0]).toMatchObject({ yearBuilt: 1990 });
  });

  it("does not save twice while a save is waiting", async () => {
    const answers: (() => void)[] = [];
    await act(async () => {
      root.render(<AddListing open onOpenChange={() => {}} onAdd={() => new Promise<void>((resolve) => answers.push(resolve))} />);
    });
    fill();
    const submit = () => act(async () => void document.querySelector("form")!.requestSubmit());
    await submit();
    await submit();
    expect(answers).toHaveLength(1);
    await act(async () => answers[0]!());
  });

  it("shows the server's refusal, keeps the entries and tries again with the same id", async () => {
    refusal = new ApiError(422, "The server says no.");
    fill();
    await press("Save listing");
    expect(document.querySelector("[role=alert]")!.textContent).toBe("The server says no.");
    expect(control("title").value).toBe("Private sale");
    await press("Save listing");
    expect(saved[1]!.externalId).toBe(saved[0]!.externalId);
  });

  it("makes an id over plain http too, where randomUUID is missing", () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal("crypto", { getRandomValues: getRandomValues.bind(crypto) });
    expect(newExternalId()).toMatch(/^[0-9a-f]{32}$/);
  });
});
