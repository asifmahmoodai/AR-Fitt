import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "react-query";
import dashboardService from "../../../services/dashboard.service";
import SuggestedItems from "./suggestedItems";

let mockState: any;
const mockDispatch = jest.fn();

jest.mock("axios", () => ({ __esModule: true, default: {} }));
jest.mock("react-redux", () => ({
  useSelector: (selector: (state: any) => unknown) => selector(mockState),
  useDispatch: () => mockDispatch,
}));
jest.mock("../../../services/dashboard.service", () => ({
  __esModule: true,
  default: { getInventory: jest.fn(), getCategories: jest.fn(), getRecommendations: jest.fn() },
}));
jest.mock("./components/categorySidebar", () => () => null);
jest.mock("../../../components/atomicComponents/ItemCard", () => ({ item }: any) => (
  <article data-testid="product-card">{item.name}</article>
));

const products = [
  "Dark Brown Lipstick", "Rosy Pink Lipstick", "Peach Lipstick",
  "Bright Red Lipstick", "Dark Green Lipstick", "Dark Purple Lipstick",
].map((name, index) => ({ id: `lipstick-${index}`, name }));

beforeEach(() => {
  localStorage.clear();
  mockDispatch.mockClear();
  mockState = {
    main: { selectedCategory: { type: "Cosmetics", category: { id: "lipsticks", name: "Lipsticks" } } },
    signup: { userDetails: { id: "test-user", isBodyScanned: false }, guestDetails: {} },
  };
  (dashboardService.getInventory as jest.Mock).mockResolvedValue({ data: { message: products } });
  (dashboardService.getCategories as jest.Mock).mockImplementation((type: string) => Promise.resolve({ data: { message: type === 'apparel'
    ? [{ id: 'shirts', name: 'Shirts', type: 'apparel' }]
    : [{ id: 'lipsticks', name: 'Lipsticks', type: 'cosmetics' }] } }));
  (dashboardService.getRecommendations as jest.Mock).mockResolvedValue({ data: { data: [], hasProfile: false, profile: null } });
});

function renderCategory(url = "/home/suggestion?type=Cosmetics&categoryName=Lipsticks&categoryId=lipsticks") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <SuggestedItems />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

test("shows all six lipsticks when a stale recommendation matches only the red lipstick", async () => {
  localStorage.setItem("recommendedColors_test-user", "red");
  renderCategory();
  expect((await screen.findAllByTestId("product-card"))).toHaveLength(6);
  for (const product of products) expect(screen.getByText(product.name)).toBeTruthy();
});

test("shows the catalogue even when no recommended colours are saved", async () => {
  renderCategory();
  expect((await screen.findAllByTestId("product-card"))).toHaveLength(6);
});

test("keeps cosmetics with names that do not contain a recommended colour visible", async () => {
  localStorage.setItem("recommendedColors_test-user", "red");
  (dashboardService.getInventory as jest.Mock).mockResolvedValue({ data: { message: [{ id: "shade-07", name: "Velvet Finish No. 07" }] } });
  renderCategory();
  expect(await screen.findByText("Velvet Finish No. 07")).toBeTruthy();
});

test("shows the empty-category message only when the API has no products", async () => {
  (dashboardService.getInventory as jest.Mock).mockResolvedValue({ data: { message: [] } });
  await act(async () => { renderCategory(); });
  expect(await screen.findByText(/Currently there are no items/)).toBeTruthy();
  expect(screen.queryAllByTestId("product-card")).toHaveLength(0);
});

test('apparel defaults to a ranked shortlist with reasons and offers the complete catalogue separately', async () => {
  mockState.main.selectedCategory = { type: 'Apparel', category: { id: 'shirts', name: 'Shirts' } };
  const catalogue = Array.from({length: 9}, (_, i) => ({ id: `shirt-${i}`, name: `Shirt ${i}` }));
  const picks = [catalogue[7], catalogue[5], catalogue[3], catalogue[1]].map(item => ({ ...item, matchReasons: ['Available in M', 'Blue matches your recommended colours'] }));
  (dashboardService.getInventory as jest.Mock).mockResolvedValue({data:{message:catalogue}});
  (dashboardService.getRecommendations as jest.Mock).mockResolvedValue({data:{data:picks,hasProfile:true,profile:{size:'M',colors:['Blue']}}});
  renderCategory('/home/suggestion?type=Apparel&categoryName=Shirts&categoryId=shirts');
  expect((await screen.findAllByTestId('product-card')).map(card=>card.textContent)).toEqual(['Shirt 7','Shirt 5','Shirt 3','Shirt 1']);
  expect(screen.getAllByText(/Available in M/)).toHaveLength(4);
  expect(screen.getByText('Your scan: size M · Blue')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Browse all'}));
  await waitFor(()=>expect(screen.getAllByTestId('product-card')).toHaveLength(9));
  fireEvent.click(screen.getByRole('button',{name:'Top picks'}));
  await waitFor(()=>expect(screen.getAllByTestId('product-card')).toHaveLength(4));
});

test('guests see their own saved scan size instead of the empty registered-user size', async () => {
  mockState.signup.userDetails = {};
  mockState.signup.guestDetails = { id:'guest-shopper', recommendedSize:'', isBodyScanned:true };
  mockState.main.selectedCategory = {type:'Apparel',category:{id:'shirts',name:'Shirts'}};
  (dashboardService.getRecommendations as jest.Mock).mockResolvedValue({data:{data:[{id:'guest-pick',name:'Guest pick'}],hasProfile:true,profile:{size:'L',colors:['Green']}}});
  renderCategory('/home/suggestion?type=Apparel&categoryName=Shirts&categoryId=shirts');
  expect(await screen.findByText('Your scan: size L · Green')).toBeTruthy();
  expect(await screen.findByText('Guest pick')).toBeTruthy();
});

test('missing scan data prompts for a scan or browsing rather than pretending random products are personalized', async () => {
  mockState.main.selectedCategory = {type:'Apparel',category:{id:'shirts',name:'Shirts'}};
  renderCategory('/home/suggestion?type=Apparel&categoryName=Shirts&categoryId=shirts');
  expect(await screen.findByText(/Complete a body scan to get personal picks/)).toBeTruthy();
  expect(screen.queryAllByTestId('product-card')).toHaveLength(0);
});
