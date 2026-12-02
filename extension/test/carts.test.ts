// Product and cart pages saved from the real sites (Webpage, Complete) on 2026-11-23.
// Delivery ZIP codes and store names in the Amazon and Home Depot pages were replaced (77843, College Station).

import { describe, expect, it } from "vitest";
import { runExtractors } from "@/lib/extractors";
import { homeDepotIds } from "@/lib/extractors/vendors/homedepot";
import { fixture } from "./helpers";

const URLS = {
  amazonProduct: "https://www.amazon.com/ELEGOO-Starter-Tutorial-Compatible-Official/dp/B01DGD2GAO/ref=sr_1_2_sspa",
  amazonCart: "https://www.amazon.com/gp/cart/view.html?ref_=nav_cart",
  digikeyProduct: "https://www.digikey.com/en/products/detail/xp-power/HPT5K0TS400/28771390",
  digikeyCart: "https://www.digikey.com/ordering/shoppingcart",
  mouserCart: "https://www.mouser.com/en/Cart/",
  walmartCart: "https://www.walmart.com/cart",
  homedepotCart: "https://www.homedepot.com/cart",
};

/** Types a value into an input on the saved page, as the user would before opening the popup. */
function type(doc: Document, selector: string, value: string): Document {
  const input = doc.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error(`no ${selector} in fixture`);
  input.value = value;
  return doc;
}

describe("Amazon", () => {
  it("reads a real product page", () => {
    const { order, found, missing } = runExtractors(fixture("amazon-product.html", URLS.amazonProduct), URLS.amazonProduct);
    expect(found.vendorRule).toBe("Amazon");
    expect(missing).toEqual([]);
    expect(order?.items).toEqual([
      {
        name: "ELEGOO UNO R3 Basic Starter Kit with Tutorial Compatible with Arduino IDE",
        partNumber: "EL-KIT-004",
        vendorSKU: "B01DGD2GAO",
        quantity: 1,
        price: 18.69,
        link: "https://www.amazon.com/dp/B01DGD2GAO",
      },
    ]);
  });

  it("reads every cart line with its quantity", () => {
    const { order, found } = runExtractors(fixture("amazon-cart.html", URLS.amazonCart), URLS.amazonCart);
    expect(found.vendorRule).toBe("Amazon");
    expect(order?.items.map(({ vendorSKU, quantity, price }) => ({ vendorSKU, quantity, price }))).toEqual([
      { vendorSKU: "B0D8RTHJDX", quantity: 2, price: 28.98 },
      { vendorSKU: "B0FH8CPXP7", quantity: 1, price: 360 },
      { vendorSKU: "B01DGD2GAO", quantity: 1, price: 18.69 },
    ]);
    expect(order?.items[0]?.name).toMatch(/^CAP 20 LB Rubber Coated Hex Dumbbell/);
    expect(order?.totalCost).toBe(436.65);
  });
});

describe("DigiKey", () => {
  it("reads a real product page with the typed quantity and its price", () => {
    const { order, found, missing } = runExtractors(fixture("digikey-product.html", URLS.digikeyProduct), URLS.digikeyProduct);
    expect(found.vendorRule).toBe("DigiKey");
    expect(missing).toEqual([]);
    expect(order?.items).toEqual([
      {
        name: "HPT5K0TS400 PROGRAMMABLE PSU 400VDC 12.5A",
        partNumber: "HPT5K0TS400",
        vendorSKU: "1470-HPT5K0TS400-ND",
        quantity: 2,
        price: 3165.02,
        link: URLS.digikeyProduct,
      },
    ]);
  });

  it("reads every cart line", () => {
    const { order } = runExtractors(fixture("digikey-cart.html", URLS.digikeyCart), URLS.digikeyCart);
    expect(order?.items).toEqual([
      {
        name: "HPT5K0TS400 PROGRAMMABLE PSU 400VDC 12.5A",
        partNumber: "HPT5K0TS400",
        vendorSKU: "1470-HPT5K0TS400-ND",
        quantity: 2,
        price: 3165.02,
        link: "https://www.digikey.com/en/products/detail/xp-power/HPT5K0TS400/28771390",
      },
      {
        name: '10046 BAG STATIC SHIELD MTL IN 4"X6"',
        partNumber: "10046",
        vendorSKU: "SCP313-ND",
        quantity: 1,
        price: 0.1,
        link: "https://www.digikey.com/en/products/detail/scs/10046/1621588",
      },
    ]);
  });

  it("uses a quantity typed in the cart", () => {
    const doc = type(fixture("digikey-cart.html", URLS.digikeyCart), 'input.part-quantity[name="Details[1].Quantity"]', "25");
    expect(runExtractors(doc, URLS.digikeyCart).order?.items[1]?.quantity).toBe(25);
  });
});

describe("Mouser cart", () => {
  it("reads every line, Mfr. # as part number and Mouser # as vendor SKU", () => {
    const { order, found, missing } = runExtractors(fixture("mouser-cart.html", URLS.mouserCart), URLS.mouserCart);
    expect(found.vendorRule).toBe("Mouser");
    expect(missing).toEqual([]);
    expect(order?.items.map(({ partNumber, vendorSKU, quantity, price }) => ({ partNumber, vendorSKU, quantity, price }))).toEqual([
      { partNumber: "LADN22A", vendorSKU: "996-LADN22A", quantity: 3, price: 55.15 },
      { partNumber: "GVAE11A", vendorSKU: "996-GVAE11A", quantity: 1, price: 35.35 },
      { partNumber: "LADN20A", vendorSKU: "996-LADN20A", quantity: 1, price: 27.51 },
    ]);
    expect(order?.items[0]?.name).toBe("LADN22A Auxiliary Contacts AUX Deca front 2NO 2NC snap-in");
    expect(order?.items[0]?.link).toMatch(/^https:\/\/www\.mouser\.com\/en\/ProductDetail\/Schneider-Electric\/LADN22A/);
    expect(order?.totalCost).toBe(228.31);
  });

  it("uses a quantity typed in the cart", () => {
    const doc = type(fixture("mouser-cart.html", URLS.mouserCart), "#CartItems_1__Quantity", "4");
    expect(runExtractors(doc, URLS.mouserCart).order?.items[1]?.quantity).toBe(4);
  });
});

describe("Walmart cart", () => {
  it("reads every line with its unit price", () => {
    const { order, found } = runExtractors(fixture("walmart-cart.html", URLS.walmartCart), URLS.walmartCart);
    expect(found.vendorRule).toBe("Walmart");
    expect(order?.vendor).toBe("Walmart");
    expect(order?.items.map(({ vendorSKU, quantity, price, link }) => ({ vendorSKU, quantity, price, link }))).toEqual([
      { vendorSKU: "19390102536", quantity: 1, price: 18, link: "https://www.walmart.com/ip/19390102536" },
      { vendorSKU: "19637459234", quantity: 2, price: 20.89, link: "https://www.walmart.com/ip/19637459234" },
    ]);
    expect(order?.items[0]?.name).toMatch(/^Apple AirTag \(2nd Generation\)/);
    expect(order?.totalCost).toBe(59.78);
  });
});

const HOMEDEPOT_PRODUCT =
  "https://www.homedepot.com/p/Philips-60-Watt-Equivalent-A19-LED-Smart-Wi-Fi-Color-Changing-Smart-Light-Bulb-powered-by-WiZ-with-Bluetooth-1-Pack-562702/313616477";

describe("Home Depot product page", () => {
  it("reads the model, Internet # and typed quantity, matching the cart", () => {
    const { order, found, missing } = runExtractors(fixture("homedepot-product.html", HOMEDEPOT_PRODUCT), HOMEDEPOT_PRODUCT);
    expect(found.vendorRule).toBe("Home Depot");
    expect(missing).toEqual([]);
    expect(order?.items).toEqual([
      {
        name: "Philips 60-Watt Equivalent A19 LED Smart Wi-Fi Color Changing Smart Light Bulb powered by WiZ with Bluetooth (1-Pack)",
        partNumber: "562702",
        vendorSKU: "313616477",
        quantity: 2,
        price: 10.38,
        link: HOMEDEPOT_PRODUCT,
      },
    ]);
    expect(order?.totalCost).toBe(20.76);
  });
});

describe("Home Depot cart", () => {
  it("reads every line, dividing the line total by the quantity", () => {
    const { order, found, missing } = runExtractors(fixture("homedepot-cart.html", URLS.homedepotCart), URLS.homedepotCart);
    expect(found.vendorRule).toBe("Home Depot");
    expect(missing).toEqual([]);
    expect(order?.items.map(({ partNumber, vendorSKU, quantity, price }) => ({ partNumber, vendorSKU, quantity, price }))).toEqual([
      { partNumber: "562702", vendorSKU: "313616477", quantity: 1, price: 10.38 },
      { partNumber: "400CV514SMT6AK3", vendorSKU: "316628924", quantity: 2, price: 18.47 },
    ]);
    expect(order?.items[1]?.name).toBe(
      "Kwikset Cove Matte Black Keyed Entry Door Knob featuring SmartKey Security and Microban Technology",
    );
    expect(order?.totalCost).toBe(47.32);
  });

  it("reads model and Internet numbers from product URLs", () => {
    expect(homeDepotIds(new URL("https://www.homedepot.com/p/Everbilt-Matte-Black-Hinge-Pin-Door-Stop-28187/314151782"))).toEqual({
      model: "28187",
      internetNumber: "314151782",
    });
    expect(homeDepotIds(new URL("https://www.homedepot.com/p/Some-Plain-Words/314151782"))).toEqual({
      model: null,
      internetNumber: "314151782",
    });
  });
});
