import { APIResponse } from "../../infra/utils/api_response/APIResponse.js";
import { APIResponseMessage } from "../../infra/utils/api_response/APIResponseMessage.js";
import { APIResponseConstants } from "../../infra/utils/api_response/APIResponseConstants.js";
import { CommonConstants } from "../../infra/utils/common/Constants.js";
import { SubscriptionPlan } from "../../entities/SubscriptionPlan.js";

export class FetchSubscriptionPlanUseCase {
  constructor(paymentServiceAdapter) {
    this.paymentServiceAdapter = paymentServiceAdapter;
  }

  async execute() {
    const repoReturnedValues = await this.paymentServiceAdapter.getProducts();
    if (repoReturnedValues[1] != null) {
      return new APIResponse(
        new APIResponseMessage(
          APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE,
          APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE_CODE
        ),
        APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE
      );
    }

    if (!repoReturnedValues[0]) {
      return new APIResponse(
        new APIResponseMessage(
          APIResponseConstants.NO_SUBSCRIPTION_FOUND_MESSAGE,
          APIResponseConstants.NO_SUBSCRIPTION_FOUND_MESSAGE_CODE
        ),
        APIResponseConstants.ITEM_NOT_FOUND
      );
    }

    const subscriptions = [];

    const products = repoReturnedValues[0].filter(product =>
      [CommonConstants.SUBSCRIPTION_PLAN_TYPE_RECURRING, CommonConstants.SUBSCRIPTION_PLAN_TYPE_ONE_TIME]
        .includes(product.metadata?.type)
    );
    const pricedProducts = await Promise.all(products.map(async product => ({
      product,
      productPricesResponse: await this.getProductPrices(product.id),
    })));
    for (const { product, productPricesResponse } of pricedProducts) {
      const recurring = product.metadata?.type === CommonConstants.SUBSCRIPTION_PLAN_TYPE_RECURRING;
      if (productPricesResponse[1] != null) {
        return productPricesResponse[1];
      }

      for (const price of productPricesResponse[0]) {
        if (Boolean(price.recurring) !== recurring || !Number.isSafeInteger(price.unit_amount)) continue;
        const plan = new SubscriptionPlan(product.id, price.unit_amount, price.id, price.currency,
          price.recurring?.interval ?? null, recurring);
        if (recurring) plan.intervalCount = price.recurring.interval_count;
        subscriptions.push(plan);
      }
    }

    return new APIResponse(
      new APIResponseMessage(
        subscriptions,
        APIResponseConstants.SUBSCTIPTION_FOUND_MESSAGE_CODE
      ),
      APIResponseConstants.SUCCESS_STATUS_CODE
    );
  }

  async getProductPrices(productID) {
    const repoReturnedValues =
      await this.paymentServiceAdapter.getProductPrices(productID, 100);
    if (repoReturnedValues[1] != null) {
      return [
        null,
        new APIResponse(
          new APIResponseMessage(
            APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE,
            APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE_CODE
          ),
          APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE
        ),
      ];
    }

    if (!repoReturnedValues[0]) {
      return [
        null,
        new APIResponse(
          new APIResponseMessage(
            APIResponseConstants.NO_SUBSCRIPTION_FOUND_MESSAGE,
            APIResponseConstants.NO_SUBSCRIPTION_FOUND_MESSAGE_CODE
          ),
          APIResponseConstants.ITEM_NOT_FOUND
        ),
      ];
    }

    return [repoReturnedValues[0], null];
  }
}
