import { APIResponse } from "../../../infra/utils/api_response/APIResponse.js";
import { APIResponseMessage } from "../../../infra/utils/api_response/APIResponseMessage.js";
import { APIResponseConstants } from "../../../infra/utils/api_response/APIResponseConstants.js";
import { CommonConstants } from "../../../infra/utils/common/Constants.js";

export class SubscriptionStatusUseCase {
  constructor(userRepository, paymentServiceAdapter) {
    this.userRepository = userRepository;
    this.paymentServiceAdapter = paymentServiceAdapter;
  }

  async execute(email, sessionID = null) {
    let repoReturnedValues = await this.userRepository.getUserByEmail(email);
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
          APIResponseConstants.USER_NOT_EXIST_MESSAGE,
          APIResponseConstants.USER_NOT_EXIST_MESSAGE_CODE
        ),
        APIResponseConstants.ITEM_NOT_FOUND
      );
    }
    const user = repoReturnedValues[0];

    let isSubscribed = user.getIsSubscribed();
    if (!isSubscribed && sessionID) {
      const [session] = await this.paymentServiceAdapter.retrieveCheckoutSession(sessionID);
      if (session?.client_reference_id === user.getID() &&
          session.mode === CommonConstants.CHECKOUT_MODE_SUBSCRIPTION &&
          session.payment_status === "paid") {
        const error = await this.userRepository.markeUserSubscribed(email);
        if (error) {
          return new APIResponse(
            new APIResponseMessage(
              APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE,
              APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE_CODE
            ),
            APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE
          );
        }
        isSubscribed = true;
      }
    }

    if (isSubscribed) {
      return new APIResponse(
        new APIResponseMessage(
          APIResponseConstants.USER_SUBSCRIBED_MESSAGE,
          APIResponseConstants.USER_SUBSCRIBED_MESSAGE_CODE
        ),
        APIResponseConstants.SUCCESS_STATUS_CODE
      );
    } else {
      return new APIResponse(
        new APIResponseMessage(
          APIResponseConstants.USER_NOT_SUBSCRIBED_MESSAGE,
          APIResponseConstants.USER_NOT_SUBSCRIBED_MESSAGE_CODE
        ),
        APIResponseConstants.SUCCESS_STATUS_CODE
      );
    }
  }
}
