import HTTPService from "./base.service";

class DashboardService extends HTTPService {
  async hasSavedBodyScan(dispatch: any): Promise<boolean> {
    const { data } = await this.get(`${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/recommendations/scan-status`, dispatch);
    return data.hasSavedScan === true || data.hasProfile === true;
  }
  getRecommendations(id: string, dispatch: any) {
    return this.get(`${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/recommendations?categoryID=${encodeURIComponent(id)}`, dispatch, { reportError: false });
  }
  getInterestRecommendations(interest: string, dispatch: any) {
    return this.get(`${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/recommendations?${new URLSearchParams({ interest, browseWithoutProfile: "true" })}`, dispatch, { reportError: false });
  }
  getImageByEmail(email: any, type: string, dispatch: any) {
    return this.get(
      `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/${type}Image?email=${email}`,
      dispatch
    );
  }
  getImageById(id: any, type: string, dispatch: any) {
    return this.get(
      `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/${type}Image?userID=${id}`,
      dispatch
    );
  }
  getCategories(type: string, dispatch: any, userId?: string) {
    const url = userId 
      ? `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/inventoryCategories?type=${type}&userid=${userId}`
      : `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/inventoryCategories?type=${type}`;
    return this.get(url, dispatch, { reportError: false });
  }
  getInventory(id: string, dispatch: any, userid: string) {
    return this.get(
      `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/category/inventoryItems?categoryID=${id}&userid=${userid}`,
      dispatch, { reportError: false }
    );
  }
  getItemImage(itemId: string, ImageUrlId: string, dispatch: any) {
    return this.get(
      `${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/itemImage/${itemId}/${ImageUrlId}`,
      dispatch
    );
  }
}
const dashboardService = new DashboardService();
export default dashboardService;
