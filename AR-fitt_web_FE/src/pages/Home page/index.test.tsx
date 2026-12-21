import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "react-query";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { createStore } from "redux";
import rootReducer from "../../redux/rootReducer";
import { setUserDetails } from "../../redux/signup/SignupActions";
import dashboardService from "../../services/dashboard.service";
import signupService from "../../services/signup.service";
import SignUp from "../SignUp";
import CategoryPage from "../SignUp/categoryPage";
import HomePage from "./index";

jest.mock("axios", () => ({ __esModule: true, default: { CancelToken: { source: () => ({}) } } }));
jest.mock("../../services/dashboard.service", () => ({
  __esModule: true,
  default: { hasSavedBodyScan: jest.fn() },
}));
jest.mock("react-camera-pro", () => {
  const React = jest.requireActual("react");
  const Camera = React.forwardRef((_props: object, ref: React.Ref<unknown>) => {
    React.useImperativeHandle(ref, () => ({ takePhoto: () => "data:image/png;base64,aGVsbG8=" }));
    return <div>Camera preview</div>;
  });
  return { Camera };
});
jest.mock("../../components/cameraTools", () => (
  { onCapture, onConfirm }: { onCapture: () => void; onConfirm: () => void }
) => (
  <>
    <button onClick={onCapture}>Capture photo</button>
    <button onClick={onConfirm}>Confirm photo</button>
  </>
));

function SelectedInterest() {
  const { search } = useLocation();
  return <div>Results for {new URLSearchParams(search).get("interest")}</div>;
}

function renderDashboard(hasSavedScan: boolean | Promise<boolean>) {
  (dashboardService.hasSavedBodyScan as jest.Mock).mockResolvedValueOnce(hasSavedScan);
  const store = createStore(rootReducer);
  store.dispatch(setUserDetails({
    id: "customer",
    email: "customer@example.com",
    firstName: "Morgan",
    lastName: "Taylor",
    isFaceScanned: true,
    isBodyScanned: false,
  }));
  return render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/home" element={<HomePage />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/categoryPage" element={<CategoryPage />} />
            <Route path="/home/suggestion" element={<SelectedInterest />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

test("A first-time scan opens the interest chooser and continues to the selected category", async () => {
  const storeImage = jest.spyOn(signupService, "storeImage").mockResolvedValueOnce({
    data: { recommendedSize: "M", recommendedCategory: { id: "shirts", name: "Shirts" } },
  });
  renderDashboard(false);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  const prompt = await screen.findByRole("dialog", { name: "Attention Required" });
  expect(screen.queryByText("Body Scanning")).toBeNull();
  fireEvent.click(within(prompt).getByRole("button", { name: "Continue" }));

  expect(await screen.findByText("Body Scanning")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
  fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm photo" }));

  expect(await screen.findByText("Choose Your Interests")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Glasses" }));
  expect(await screen.findByText("Results for accessories-Glasses")).toBeTruthy();
  storeImage.mockRestore();
});

test("Closing the camera prompt keeps the shopper on the Dashboard", async () => {
  renderDashboard(false);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  const prompt = await screen.findByRole("dialog", { name: "Attention Required" });
  fireEvent.click(within(prompt).getByRole("button", { name: "Close" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("heading", { name: "Welcome! Morgan Taylor" })).toBeTruthy();
});

test("Dashboard Continue opens the interest chooser when a body scan is already saved", async () => {
  renderDashboard(true);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  expect(await screen.findByText("Choose Your Interests")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Dashboard Continue keeps its label while checking for a saved scan", async () => {
  let finishScanCheck!: (hasSavedScan: boolean) => void;
  renderDashboard(new Promise<boolean>((resolve) => {
    finishScanCheck = resolve;
  }));
  const button = screen.getByRole("button", { name: "Continue" });
  fireEvent.click(button);

  await waitFor(() => expect(button).toHaveProperty("disabled", true));
  expect(screen.getByRole("button", { name: "Continue" })).toBe(button);

  finishScanCheck(false);
  expect(await screen.findByRole("dialog", { name: "Attention Required" })).toBeTruthy();
});

test("Skipping Body Scanning from Dashboard Continue opens the interest chooser", async () => {
  renderDashboard(false);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  const prompt = await screen.findByRole("dialog", { name: "Attention Required" });
  fireEvent.click(within(prompt).getByRole("button", { name: "Continue" }));

  expect(await screen.findByText("Body Scanning")).toBeTruthy();
  fireEvent.click(screen.getByText("Skip"));

  expect(await screen.findByText("Choose Your Interests")).toBeTruthy();
});
