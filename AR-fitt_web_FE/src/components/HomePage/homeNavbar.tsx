import { useMutation, useQueryClient } from "react-query";
import axios from "axios";
import { MouseEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { initializeSignUpState } from "../../redux/signup/SignupActions";
import { Alert, Box, Grid, Menu, MenuItem, Badge } from "@mui/material";
import RedirectionModal from "./redirectionModal";
import SvgIconFromPublic from "../atomicComponents/svgIcon";
import { RootState } from "../../redux/rootReducer";
import dashboardService from "../../services/dashboard.service";
import { bodyScanStatusKey } from "../../utils/bodyScanStatus";
import navbarData from "../../utils/constants/JSON/homeNavbarLinks.json";
import { getCatalogueInterest, lastCatalogueInterest, normalizeCatalogueType } from "../../utils/catalogueInterests";
import ShoppingCartIcon from "@mui/icons-material/ShoppingCart";

const HomeNavbar = () => {
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const currentLocationKey = useRef(location.key);
  const userId = useSelector((state: RootState) => state.signup.userDetails?.id || state.signup.guestDetails?.id);
  const { mutate: checkCatalogueScan, data, isLoading, isError, variables, reset } = useMutation(
    (_entry: { path: string; locationKey: string }) => dashboardService.hasSavedBodyScan(dispatch)
  );
  const pendingScanPath = data === false && variables?.locationKey === location.key
    ? variables.path
    : undefined;

  useEffect(() => {
    currentLocationKey.current = location.key;
  }, [location.key]);

  const handleCatalogueLink = (event: MouseEvent<HTMLElement>, path: string) => {
    if (!path.startsWith("/home/catalogue?") || event.defaultPrevented ||
      event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;

    event.preventDefault();
    checkCatalogueScan({ path, locationKey: location.key }, {
      onSuccess: (hasSavedScan, entry) => {
        if (!hasSavedScan || entry.locationKey !== currentLocationKey.current) return;
        queryClient.setQueryData(bodyScanStatusKey(userId), true);
        navigate(entry.path);
      },
    });
  };

  const params = new URLSearchParams(location.search);
  const interest = getCatalogueInterest(lastCatalogueInterest(params.getAll("interest")));
  const catalogueType = interest?.type || normalizeCatalogueType(params.get("type"));
  const activeLink = ["/home/suggestion", "/home/catalogue"].includes(location.pathname)
    ? `/home/catalogue?type=${catalogueType}`
    : `${location.pathname}${location.hash}`;
  const cartCount = useSelector((state: any) =>
    state.cart.items.reduce((sum: number, item: { quantity: number }) => sum + item.quantity, 0)
  );

  const [anchorEl, setAnchorEl] = useState(null);
  const [mobileAnchorEl, setMobileAnchorEl] = useState(null);

  const anchorTagStyling =
    "no-underline m-0 p-0 font-Montserrat font-bold max-sm:hidden max-md:text-xs text-sm cursor-pointer";

  const handleClick = (event: any) => {
    setAnchorEl(event.currentTarget);
  };
  const handleMobileMenuClick = (event: any) => {
    setMobileAnchorEl(event.currentTarget);
  };
  const handleClose = () => {
    setAnchorEl(null);
  };
  const handleMobileMenuClose = () => {
    setMobileAnchorEl(null);
  };
  const handleLogout = () => {
    queryClient.clear();
    delete axios.defaults.headers.common.Authorization;
    delete (axios.defaults.headers as any).Authorization;
    dispatch(initializeSignUpState());

     Object.keys(localStorage).forEach((key) => {
      if (!key.startsWith("recommendedColors_")) {
        localStorage.removeItem(key); // Clear all keys except recommended colors
      }
    });

    // localStorage.clear();
    sessionStorage.clear();
    navigate("/");
    handleClose();
  };
  const handleAccountManagement = () => {
    // Add your account management logic here
    handleClose();
  };

  return (
    <Grid
      item
      container
      className="bg-gray-100 rounded-lg py-4 px-8 flex flex-col gap-5 mb-2 w-full"
    >
      {/* Navbar Top Row */}
      <Grid item container className="flex justify-between items-center">
        <img
          className="w-8 h-8 cursor-pointer"
          src="/assets/images/logo.png"
          alt="logo"
          onClick={() => navigate("/home")}
        />
        <Grid item className="flex gap-4 items-center">
          <Box className="bg-gray-100 rounded-full p-1 w-5 h-5 shadow-xl flex items-center justify-center max-sm:hidden">
            <SvgIconFromPublic
              src={`${process.env.PUBLIC_URL}/assets/icons/svg/favourite.svg`}
              className="w-4 h-4"
            />
          </Box>
          {/* Cart Icon with Badge */}
          <Box className="bg-gray-100 rounded-full p-1 w-5 h-5 shadow-xl flex items-center justify-center cursor-pointer" onClick={() => navigate('/cart')}>
            <Badge badgeContent={cartCount} color="secondary" showZero>
              <ShoppingCartIcon fontSize="small" />
            </Badge>
          </Box>
          <Box
            className="bg-gray-100 rounded-full p-1 w-5 h-5 shadow-xl flex items-center justify-center cursor-pointer"
            aria-controls="simple-menu"
            aria-haspopup="true"
            onClick={handleClick}
          >
            <SvgIconFromPublic
              src={`${process.env.PUBLIC_URL}/assets/icons/svg/person.svg`}
              className="w-5 h-5"
            />
          </Box>
          <Box
            className="sm:hidden bg-white rounded-full p-1 w-5 h-5 shadow-xl flex items-center justify-center cursor-pointer"
            aria-controls="simple-menu"
            aria-haspopup="true"
            onClick={handleMobileMenuClick}
          >
            <SvgIconFromPublic
              src={`${process.env.PUBLIC_URL}/assets/icons/svg/hamburger.svg`}
              className="w-5 h-5"
            />
          </Box>
          <Menu
            id="menu"
            anchorEl={anchorEl}
            keepMounted
            open={Boolean(anchorEl)}
            onClose={handleClose}
          >
            <MenuItem onClick={() => { navigate("/orders"); handleClose(); }}>My Orders</MenuItem>
            <MenuItem onClick={handleAccountManagement}>
              Account Management
            </MenuItem>
            <MenuItem onClick={handleLogout}>Log Out</MenuItem>
          </Menu>
          <Menu
            id="menu"
            anchorEl={mobileAnchorEl}
            keepMounted
            open={Boolean(mobileAnchorEl)}
            onClose={handleMobileMenuClose}
          >
            <MenuItem onClick={() => { navigate("/orders"); handleMobileMenuClose(); }}>My Orders</MenuItem>
            {navbarData.map(item => (
              <MenuItem
                key={item.link}
                component={Link}
                to={item.link}
                aria-current={item.link === activeLink ? "page" : undefined}
                onClick={(event) => {
                  handleMobileMenuClose();
                  handleCatalogueLink(event, item.link);
                }}
              >
                {item.name}
              </MenuItem>
            ))}
          </Menu>
        </Grid>
      </Grid>
      {/* Horizontal Line */}
      <div className="bg-gray-200 w-full h-[2px] rounded-full max-sm:hidden"></div>
      {/* Options */}
      <Grid item container className="flex justify-between max-sm:hidden">
        {navbarData.map(item => (
          <Link
            key={item.link}
            to={item.link}
            onClick={(event) => handleCatalogueLink(event, item.link)}
            aria-current={item.link === activeLink ? "page" : undefined}
            className={`${anchorTagStyling} ${item.link === activeLink ? "text-primaryDark" : "text-gray-300"}`}
          >
            {item.name}
          </Link>
        ))}
      </Grid>
      {variables?.locationKey === location.key && isLoading && (
        <span className="sr-only" role="status">Checking your saved body scan</span>
      )}
      {variables?.locationKey === location.key && isError && (
        <Alert severity="error">Could not check your saved scan. Select the catalogue again to retry.</Alert>
      )}
      <RedirectionModal
        open={Boolean(pendingScanPath)}
        onClose={reset}
        onContinue={() => {
          if (!pendingScanPath) return;
          reset();
          navigate("/signup", { state: { cataloguePath: pendingScanPath } });
        }}
      />
    </Grid>
  );
};

export default HomeNavbar;
