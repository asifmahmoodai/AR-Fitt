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
  default: { getInventory: jest.fn(), getCategories: jest.fn(), getRecommendations: jest.fn(), getInterestRecommendations: jest.fn() },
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
  (dashboardService.getInterestRecommendations as jest.Mock).mockResolvedValue({ data: { data: [], hasProfile: false, profile: null } });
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

test('Cosmetics only loads cosmetic inventory when a link carries an old apparel category', async () => {
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  renderCategory('/home/suggestion?type=Cosmetics&categoryId=shirts&categoryName=Shirts');

  expect(await screen.findByRole('heading', { name: 'Lipsticks' })).toBeTruthy();
  expect(await screen.findByText('Dark Brown Lipstick')).toBeTruthy();
  expect(getInventory).toHaveBeenCalledTimes(1);
  expect(getInventory).toHaveBeenCalledWith('lipsticks', mockDispatch, 'test-user');
  expect(screen.queryByRole('button', { name: 'Take a body photo' })).toBeNull();
});

test('an empty cosmetics catalogue stays in Cosmetics and offers no body scan', async () => {
  (dashboardService.getCategories as jest.Mock).mockImplementation((type: string) => type === 'cosmetics'
    ? Promise.reject({ response: { status: 404 } })
    : Promise.resolve({ data: { message: [{ id: 'shirts', name: 'Shirts', type: 'apparel' }] } }));
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  renderCategory('/home/suggestion?type=Cosmetics&categoryId=shirts');

  expect(await screen.findByText('No cosmetics products are currently available.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Cosmetics' })).toBeTruthy();
  expect(getInventory).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Take a body photo' })).toBeNull();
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

test('a saved scan without usable fit data keeps the category open without asking for another scan', async () => {
  (dashboardService.getInterestRecommendations as jest.Mock).mockResolvedValue({
    data: { data: [], hasSavedScan: true, hasProfile: false },
  });
  renderCategory('/home/suggestion?type=Apparel&interest=apparels-Jeans');

  expect(await screen.findByText('Your saved scan has no fit recommendations for this category.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Jeans' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Take a body photo' })).toBeNull();
});

test('an interest with no scan shows its unranked catalogue and no scan prompt', async () => {
  (dashboardService.getInterestRecommendations as jest.Mock).mockResolvedValue({
    data: { data: [{ id: 'jeans', name: 'Blue Jeans' }], hasProfile: false, view: 'catalogue' },
  });
  renderCategory('/home/suggestion?type=Apparel&interest=apparels-Jeans');

  expect(await screen.findByText('Blue Jeans')).toBeTruthy();
  expect(screen.queryByText(/ranked using your saved/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Take a body photo' })).toBeNull();
});

test('uses personalized results for the last selected interest, even with an old catalogue category or browse-all link', async () => {
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  const getPicks = dashboardService.getInterestRecommendations as jest.Mock;
  getPicks.mockClear();
  getPicks.mockResolvedValue({ data: {
    data: [{ id: 'black-jeans', name: 'Black Jeans', matchReasons: ['Available in M'] }],
    hasProfile: true,
    profile: { size: 'M', colors: [] },
  } });
  renderCategory('/home/suggestion?type=Apparel&interest=apparels-Tops&interest=apparels-Jeans&categoryId=jackets&view=all');

  expect(await screen.findByRole('heading', { name: 'Jeans' })).toBeTruthy();
  expect((await screen.findAllByTestId('product-card')).map(card => card.textContent)).toEqual(['Black Jeans']);
  expect(screen.getByText('Available in M')).toBeTruthy();
  expect(getPicks).toHaveBeenCalledTimes(1);
  expect(getPicks).toHaveBeenCalledWith('apparels-Jeans', mockDispatch);
  expect(getInventory).not.toHaveBeenCalled();
});

test('a saved scan with no matches does not show all products or request another scan', async () => {
  (dashboardService.getInterestRecommendations as jest.Mock).mockResolvedValue({ data: {
    data: [], hasProfile: true, profile: { size: 'XL', colors: [] },
  } });
  renderCategory('/home/suggestion?interest=apparels-Pants');
  expect(await screen.findByText('No strong matches are available in this category for your scan.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Take a body photo' })).toBeNull();
  expect(screen.queryByTestId('product-card')).toBeNull();
});

test('Outerwear opens jacket and hoodie inventory when interest recommendations are unavailable', async () => {
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  (dashboardService.getInterestRecommendations as jest.Mock).mockRejectedValue({ response: { status: 400 } });
  (dashboardService.getCategories as jest.Mock).mockImplementation((type: string) => Promise.resolve({ data: {
    message: type === 'apparel' ? ['Hoodies', 'Jackets', 'Pants'].map(name => ({ id: name, name, type })) : [],
  } }));
  getInventory.mockImplementation((id: string) => Promise.resolve({ data: { message: [{ id, name: `Product in ${id}` }] } }));

  renderCategory('/home/suggestion?interest=apparels-Outwear');
  expect(await screen.findByText('Product in Hoodies')).toBeTruthy();
  expect(screen.getByText('Product in Jackets')).toBeTruthy();
  expect(getInventory.mock.calls.map(([id]) => id)).toEqual(['Hoodies', 'Jackets']);
  expect(screen.queryByText(/ranked using your saved/)).toBeNull();
  expect(screen.queryByText(/Unable to load these products/)).toBeNull();
});

test('Glasses offers colour-based suggestions and a separate frame catalogue', async () => {
  (dashboardService.getCategories as jest.Mock).mockImplementation((type: string) => Promise.resolve({ data: {
    message: type === 'glasses' ? [{ id: 'frames', name: 'Optical Frames', type }] : [],
  } }));
  (dashboardService.getInterestRecommendations as jest.Mock).mockResolvedValue({ data: {
    data: [{ id: 'brown', name: 'Brown Frames', matchReasons: ['Brown matches your recommended colours'] }],
    hasProfile: true, profile: { size: null, colors: ['Brown'] },
  } });
  (dashboardService.getInventory as jest.Mock).mockResolvedValue({ data: { message: [
    { id: 'brown', name: 'Brown Frames' }, { id: 'black', name: 'Black Frames' },
  ] } });

  renderCategory('/home/suggestion?interest=accessories-Glasses');
  expect(await screen.findByText('Saved colours: Brown')).toBeTruthy();
  expect(await screen.findByText('Brown Frames')).toBeTruthy();
  expect(screen.queryByText('Black Frames')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Browse all' }));
  expect(await screen.findByText('Black Frames')).toBeTruthy();
});

test('Jewelry lists the supported groups without requesting recommendations', async () => {
  (dashboardService.getCategories as jest.Mock).mockImplementation((type: string) => Promise.resolve({ data: {
    message: type === 'jewelry' ? ['Sets', 'Lockets', 'Earrings Combination', 'Rings'].map(name => ({ id: name, name, type })) : [],
  } }));
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  getInventory.mockImplementation((id: string) => Promise.resolve({ data: { message: [{ id, name: id }] } }));
  const getPicks = dashboardService.getInterestRecommendations as jest.Mock;
  getPicks.mockClear();

  renderCategory('/home/suggestion?interest=accessories-Jewelry');
  expect(await screen.findByText('Earrings Combination')).toBeTruthy();
  expect(getInventory.mock.calls.map(([id]) => id)).toEqual(['Sets', 'Lockets', 'Earrings Combination']);
  expect(getPicks).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Top picks' })).toBeNull();
});

test.each([
  ['Jewelry', ['Sets', 'Rings']],
  ['Glasses', ['Optical Frames', 'Sunglasses']],
])('the %s catalogue includes every category and shows recently updated items first', async (type, groups) => {
  (dashboardService.getCategories as jest.Mock).mockImplementation((kind: string) => Promise.resolve({ data: {
    message: kind === type.toLowerCase() ? groups.map(name => ({ id: name, name, type: kind })) : [],
  } }));
  const getInventory = dashboardService.getInventory as jest.Mock;
  getInventory.mockClear();
  getInventory.mockImplementation((id: string) => Promise.resolve({ data: { message: [
    { id, name: `Product in ${id}`, modifiedAt: id === groups[0] ? '2026-12-01' : '2026-12-20' },
  ] } }));
  const getPicks = dashboardService.getInterestRecommendations as jest.Mock;
  getPicks.mockClear();

  renderCategory(`/home/catalogue?type=${type}`);
  expect((await screen.findAllByTestId('product-card')).map(card => card.textContent)).toEqual([
    `Product in ${groups[1]}`, `Product in ${groups[0]}`,
  ]);
  expect(getInventory.mock.calls.map(([id]) => id)).toEqual(groups);
  expect(getPicks).not.toHaveBeenCalled();
});
