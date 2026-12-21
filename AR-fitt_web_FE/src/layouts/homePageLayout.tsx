import React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Grid } from "@mui/material";
import { useSelector } from "react-redux";
import { RootState } from "../redux/rootReducer";
import HomeNavbar from "../components/HomePage/homeNavbar";
import CONSTANTS from "../utils/constants/CONSTANTS";
import UnauthorisedPage from "../pages/Unauthorised page/unauthorisedPage";
import { isTokenValid } from "../utils/helpers/auth";

const HomeLayout: React.FC = () => {
  const location = useLocation();
  const isHomePage = location.pathname === "/home";
  const userDetails = useSelector(
    (state: RootState) => state.signup.userDetails
  );
  const guestDetails = useSelector(
    (state: RootState) => state.signup.guestDetails
  );

  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);

  return (
    <>
      {isTokenValid(token) && (userDetails.id || guestDetails.id) ? (
        <Grid
          className="p-2 h-screen overflow-auto flex justify-center"
          style={
            isHomePage
              ? {
                  backgroundImage:
                    'url("/assets/images/homePage/homeHeroBg.png")',
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  overflowY: "auto",
                  maxHeight: "100vh",
                }
              : { backgroundColor: "white" }
          }
        >
          <Grid className="max-w-[1440px] w-full min-h-full">
            <HomeNavbar />
            <Outlet />
          </Grid>
        </Grid>
      ) : (
        <UnauthorisedPage />
      )}
    </>
  );
};

export default HomeLayout;
