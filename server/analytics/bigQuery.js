import { createPurchaseEventInMoe } from "../modules/moe/controllers/index.js";
import { insertBigqueryEvent } from "./helpers/index.js";
import {
  getBundleDetailsViaBundleVariant,
  getProductVariantDataFromShopify,
} from "./helpers/shopify.js";

/**
 * Insert custom purchase event in bigquery
 * @param {string} shop - shopify store handle Ex: swiss-local-dev.myshopify.com
 * @param {object} payload
 */
const createCustomPurchaseEventInBiqQuery = async (shop, payload) => {
  try {
    console.log("Creating analytics entry 👉");
    let lineItemDetails = [];
    for (let i = 0; i < payload.line_items.length; i++) {
      let variant = payload.line_items[i];
      let variantId = variant.variant_id;
      let variantAdditionalData = await getProductVariantDataFromShopify(
        shop,
        variantId
      );
      let structurredVariantData = {
        id: variantId,
        quantity: variant.quantity,
        ean: variantAdditionalData.barcode,
        mrp: variantAdditionalData.compareAtPrice
          ? Number(variantAdditionalData.compareAtPrice)
          : 0,
        price: Number(variantAdditionalData.price),
        sku: variantAdditionalData.sku,
        title: variantAdditionalData.product.title,
        tags: [],
        tags_v2: variantAdditionalData.product?.tags.join(",") || "",
        variant: variant.variant_title,
        productId: variant.product_id,
        currentInventory: variantAdditionalData.inventoryQuantity,
      };
      lineItemDetails.push(structurredVariantData);
    }
    let structuredData = {
      orderId: payload.name,
      shopifyOrderId: payload.id,
      createdAt: payload.created_at,
      couponCode: payload.discount_codes[0]?.code || "",
      couponValue: payload.discount_codes[0]?.amount
        ? Number(payload.discount_codes[0]?.amount)
        : 0,
      totalPrice: payload?.total_price ? Number(payload.total_price) : 0,
      shippingPrice: payload?.total_shipping_price_set?.shop_money?.amount
        ? Number(payload?.total_shipping_price_set?.shop_money?.amount)
        : 0,
      subTotalPrice: payload.total_line_items_price
        ? Number(payload.total_line_items_price)
        : 0,
      partiallyPaidAmount:
        Number(payload.total_outstanding) < Number(payload.total_price)
          ? Number(payload.total_price) - Number(payload.total_outstanding)
          : 0,
      isSwissCashUtilised: payload.tags
        .toLowerCase()
        .split(",")
        .map((el) => el.trim())
        .find((el) => el == "swiss cash")
        ? true
        : false,
      utmSource:
        payload.note_attributes.find((el) => el.name == "utm_source")?.value ||
        "",
      utmMedium:
        payload.note_attributes.find((el) => el.name == "utm_medium")?.value ||
        "",
      utmCampaign:
        payload.note_attributes.find((el) => el.name == "utm_campaign")
          ?.value || "",
      landingPage:
        payload.note_attributes.find((el) => el.name == "full_url")?.value ||
        "",
      cod: payload.tags
        .toLowerCase()
        .split(",")
        .map((el) => el.trim())
        .find((el) => el == "cod")
        ? true
        : false,
      customerName: payload.customer
        ? payload.customer.first_name + " " + payload.customer.last_name
        : null,
      customerPhone: payload.customer ? payload.customer.phone : null,
      customerEmail: payload.customer ? payload.customer.email : null,
      lineItems: lineItemDetails,
    };
    let excludeKeys = new Set(["lineItems"]);
    let eventParams = Object.entries(structuredData)
      .filter(([key]) => !excludeKeys.has(key))
      .map(([key, value]) => ({
        key,
        value: convertValue(value),
      }));
    let checkForBundle = payload.line_items.find((el) =>
      el.properties.find((el) => el.name == "_shopifyBundleVariant")
    );
    let eventPayload = {
      event_name: "purchase_custom_v2",
      event_params: eventParams,
      items: structuredData.lineItems.map((el) => ({
        variantId: el.id + "",
        quantity: el.quantity,
        ean: el.ean,
        mrp: el.mrp,
        price: el.price,
        sku: el.sku,
        title: el.title,
        productId: el.productId,
        variant: el.variant,
        currentInventory: el.currentInventory,
        tags: el.tags || "",
        tags_v2: el.tags_v2,
      })),
      event_date: new Date().toISOString(),
      timestamp: Date.now(),
    };
    let bundlesList = [];
    if (checkForBundle) {
      let listOfBundelsInOrder = payload.line_items
        .filter((el) =>
          el.properties.find((el) => el.name == "_shopifyBundleVariant")
        )
        .map((el) => ({
          quantity: el.quantity,
          id: el.properties.find((el) => el.name == "_shopifyBundleVariant")
            .value,
        }));
      const seen = new Map();
      const uniqueBundleList = listOfBundelsInOrder.filter((el) => {
        return seen.has(el.id) ? false : seen.set(el.id, true);
      });
      let bundlesData = [];
      for (let i = 0; i < uniqueBundleList.length; i++) {
        let variantId = uniqueBundleList[i].id;
        let quantity = uniqueBundleList[i].quantity;
        let bundleDetails = await getBundleDetailsViaBundleVariant(
          shop,
          variantId
        );
        bundleDetails["quantity"] = quantity;
        bundlesList.push(bundleDetails);
      }
    }
    eventPayload["bundles"] = bundlesList;
    const insertion = await insertBigqueryEvent(eventPayload);
    await createPurchaseEventInMoe(structuredData);
  } catch (err) {
    throw new Error(
      "Failed to create custom purchase event in bigquery reason -->" +
        err.message
    );
  }
};

/**
 * Insert custom order cancel event in bigquery
 * @param {string} shop - shopify store handle Ex: swiss-local-dev.myshopify.com
 * @param {object} payload
 */
const createOrderCancelledEventInBigQuery = async (shop, payload) => {
  try {
    console.log("Creating analytics entry for order cancelled👉");
    let lineItemDetails = [];
    for (let i = 0; i < payload.line_items.length; i++) {
      let variant = payload.line_items[i];
      let variantId = variant.variant_id;
      let variantAdditionalData = await getProductVariantDataFromShopify(
        shop,
        variantId
      );
      let structurredVariantData = {
        id: variantId,
        quantity: variant.quantity,
        ean: variantAdditionalData.barcode,
        mrp: variantAdditionalData.compareAtPrice
          ? Number(variantAdditionalData.compareAtPrice)
          : 0,
        price: Number(variantAdditionalData.price),
        sku: variantAdditionalData.sku,
        title: variantAdditionalData.product.title,
        tags: [],
        tags_v2: variantAdditionalData.product?.tags.join(",") || "",
        variant: variant.variant_title,
        productId: variant.product_id,
        currentInventory: variantAdditionalData.inventoryQuantity,
      };
      lineItemDetails.push(structurredVariantData);
    }
    let structuredData = {
      orderId: payload.name,
      shopifyOrderId: payload.id,
      tags: payload.tags,
      createdAt: payload.created_at,
      couponCode: payload.discount_codes[0]?.code || "",
      couponValue: payload.discount_codes[0]?.amount
        ? Number(payload.discount_codes[0]?.amount)
        : 0,
      totalPrice: payload?.total_price ? Number(payload.total_price) : 0,
      shippingPrice: payload?.total_shipping_price_set?.shop_money?.amount
        ? Number(payload?.total_shipping_price_set?.shop_money?.amount)
        : 0,
      subTotalPrice: payload.total_line_items_price
        ? Number(payload.total_line_items_price)
        : 0,
      partiallyPaidAmount:
        Number(payload.total_outstanding) < Number(payload.total_price)
          ? Number(payload.total_price) - Number(payload.total_outstanding)
          : 0,
      isSwissCashUtilised: payload.tags
        .toLowerCase()
        .split(",")
        .map((el) => el.trim())
        .find((el) => el == "swiss cash")
        ? true
        : false,
      utmSource:
        payload.note_attributes.find((el) => el.name == "utm_source")?.value ||
        "",
      utmMedium:
        payload.note_attributes.find((el) => el.name == "utm_medium")?.value ||
        "",
      utmCampaign:
        payload.note_attributes.find((el) => el.name == "utm_campaign")
          ?.value || "",
      landingPage:
        payload.note_attributes.find((el) => el.name == "full_url")?.value ||
        "",
      cod: payload.tags
        .toLowerCase()
        .split(",")
        .map((el) => el.trim())
        .find((el) => el == "cod")
        ? true
        : false,
      customerName: payload.customer
        ? payload.customer.first_name + " " + payload.customer.last_name
        : null,
      customerPhone: payload.customer ? payload.customer.phone : null,
      customerEmail: payload.customer ? payload.customer.email : null,
      lineItems: lineItemDetails,
    };
    let excludeKeys = new Set(["lineItems"]);
    let eventParams = Object.entries(structuredData)
      .filter(([key]) => !excludeKeys.has(key))
      .map(([key, value]) => ({
        key,
        value: convertValue(value),
      }));

    let eventPayload = {
      event_name: "order_cancelled_v2",
      event_params: eventParams,
      items: structuredData.lineItems.map((el) => ({
        variantId: el.id + "",
        quantity: el.quantity,
        ean: el.ean,
        mrp: el.mrp,
        price: el.price,
        sku: el.sku,
        title: el.title,
        productId: el.productId,
        variant: el.variant,
        tags_v2: el.tags_v2,
        currentInventory: el.currentInventory,
      })),
      event_date: new Date().toISOString(),
      timestamp: Date.now(),
    };
    const insertion = await insertBigqueryEvent(eventPayload);
  } catch (err) {
    throw new Error(
      "Failed to create custom order cancel in bigquery reason -->" +
        err.message
    );
  }
};

/**
 * @param {*} payload
 */
const createOrderRtoEventInBigQuery = async (payload) => {
  try {
    console.log("Creating rto analytics entry 👉");
    const structuredData = {
      orderId: payload.name,
      shopifyOrderId: payload.id.replace("gid://shopify/Order/", ""),
      createdAt: payload.createdAt,
      couponCode: payload.discountCode,
      couponValue:
        Number(payload.totalDiscountsSet.presentmentMoney.amount) || 0,
      totalPrice:
        Number(payload.currentTotalPriceSet.presentmentMoney.amount) || 0,
      shippingPrice:
        Number(payload.totalShippingPriceSet.presentmentMoney.amount) || 0,
      subTotalPrice: payload.totalDiscountsSet.presentmentMoney.amount
        ? Number(payload.currentTotalPriceSet.presentmentMoney.amount) +
          Number(payload.totalDiscountsSet.presentmentMoney.amount) -
          (Number(payload.totalShippingPriceSet.presentmentMoney.amount) || 0)
        : Number(payload.currentTotalPriceSet.presentmentMoney.amount),
      isSwissCashUtilised: payload.tags
        .map((el) => el.trim())
        .find((el) => el.toLowerCase() == "swiss cash")
        ? true
        : false,
      utmSource:
        payload.customAttributes.find((el) => el.key == "utm_source")?.value ||
        "",
      utmMedium:
        payload.customAttributes.find((el) => el.key == "utm_medium")?.value ||
        "",
      utmCampaign:
        payload.customAttributes.find((el) => el.key == "utm_campaign")
          ?.value || "",
      landingPage:
        payload.customAttributes.find((el) => el.key == "full_url")?.value ||
        "",
      cod: payload.tags
        .map((el) => el.trim())
        .find((el) => el.toLowerCase() == "cod")
        ? true
        : false,
      customerName: payload.customer ? payload.customer.displayName : null,
      customerPhone: payload.customer?.defaultPhoneNumber?.phoneNumber || null,
      customerEmail:
        payload.customer?.defaultEmailAddress?.emailAddress || null,
      lineItems: payload.lineItems.map((el) => ({
        id:
          el?.variant?.id?.replace("gid://shopify/ProductVariant/", "") || null,
        quantity: el.quantity || 0,
        ean: el?.variant?.barcode || null,
        mrp: Number(el.variant?.compareAtPrice || 0),
        price: Number(el?.variant?.price || 0),
        sku: el.variant?.sku,
        variant: el.variant?.title || "",
        title: el.variant?.product?.title || "",
        tags_v2: el?.product?.tags,
        productId:
          el?.variant?.product.id.replace("gid://shopify/Product/", "") || "",
      })),
    };
    let excludeKeys = new Set(["lineItems"]);
    let eventParams = Object.entries(structuredData)
      .filter(([key]) => !excludeKeys.has(key))
      .map(([key, value]) => ({
        key,
        value: convertValue(value),
      }));
    let eventPayload = {
      event_name: "rto_order",
      event_params: eventParams,
      items: structuredData.lineItems.map((el) => ({
        variantId: el.id + "",
        quantity: el.quantity,
        ean: el.ean,
        mrp: el.mrp,
        price: el.price,
        sku: el.sku,
        title: el.title,
        productId: el.productId,
        variant: el.variant,
        currentInventory: el.currentInventory,
        tags_v2: el.tags_v2,
      })),
      event_date: new Date().toISOString(),
      timestamp: Date.now(),
    };
    const insertion = await insertBigqueryEvent(eventPayload);
  } catch (err) {
    throw new Error(
      "Failed to create custom purchase event in bigquery reason -->" +
        err.message
    );
  }
};
function convertValue(value) {
  if (typeof value === "string") {
    return { string_value: value };
  } else if (typeof value === "number") {
    // Distinguish float vs int
    return Number.isInteger(value)
      ? { int_value: value }
      : { float_value: value };
  } else if (typeof value === "boolean") {
    return { string_value: value.toString() }; // Store as string
  } else {
    return { string_value: JSON.stringify(value) }; // Store nested/complex objects as JSON
  }
}
export {
  createCustomPurchaseEventInBiqQuery,
  createOrderCancelledEventInBigQuery,
  createOrderRtoEventInBigQuery,
};
