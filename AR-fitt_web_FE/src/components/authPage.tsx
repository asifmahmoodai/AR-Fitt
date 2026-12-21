import { ReactNode } from "react";
import { Box, IconButton, Link, SvgIcon, Typography } from "@mui/material";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import AssetSection from "./assetSection";

interface AuthPageProps {
  title: string;
  backgroundSrc: string;
  modelsSrc: string;
  formWidth: number;
  children: ReactNode;
}

const AuthPage = ({ title, backgroundSrc, modelsSrc, formWidth, children }: AuthPageProps) => {
  const navigate = useNavigate();

  return (
    <Box
      component="main"
      sx={{
        minHeight: "100vh",
        color: "#183534",
        fontFamily: "Montserrat, sans-serif",
        bgcolor: "#fff",
      }}
    >
      <Box
        aria-hidden="true"
        sx={{
          display: "none",
          "@media (min-width: 640px)": { display: "block" },
          position: "fixed",
          inset: "0 auto 0 0",
          width: "40%",
        }}
      >
        <AssetSection backgroundSrc={backgroundSrc} modelsSrc={modelsSrc} className="!w-full" />
      </Box>
      <Box
        component="section"
        aria-labelledby="auth-page-title"
        sx={{
          position: "relative",
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          bgcolor: "#fff",
          "@media (min-width: 640px)": { ml: "35%", borderTopLeftRadius: "40px" },
        }}
      >
        <Box
          component="header"
          sx={{
            boxSizing: "border-box",
            display: "grid",
            gridTemplateColumns: { xs: "45px minmax(0, 1fr) 45px", sm: "60px minmax(0, 1fr) 60px" },
            alignItems: "center",
            gap: { xs: 1, sm: 2 },
            px: { xs: 2, sm: 3, lg: 3.5 },
            pt: { xs: 2, sm: 3.5 },
            minHeight: { xs: 76, sm: 100 },
          }}
        >
          <IconButton
            aria-label="Back"
            onClick={() => window.history.state?.idx > 0 ? navigate(-1) : navigate("/")}
            sx={{
              justifySelf: "start",
              width: 45,
              height: 45,
              padding: 0,
              color: "#fff",
              bgcolor: "#408589",
              "&:hover": { bgcolor: "#316d70" },
              "&.Mui-focusVisible": { outline: "2px solid #07545a", outlineOffset: 3 },
            }}
          >
            <SvgIcon sx={{ fontSize: 34 }}>
              <path
                d="M21 12H3M12 3l-9 9 9 9"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </SvgIcon>
          </IconButton>
          <Typography
            id="auth-page-title"
            component="h1"
            sx={{
              fontFamily: "inherit",
              fontSize: { xs: 22, sm: 30 },
              fontWeight: 700,
              color: "#408589",
              textAlign: "center",
              lineHeight: 1.2,
            }}
          >
            {title}
          </Typography>
          <Link component={RouterLink} to="/" aria-label="ARFitt home" underline="none">
            <Box
              component="img"
              alt="ARFitt"
              src="/assets/images/logo.png"
              sx={{ display: "block", width: "100%" }}
            />
          </Link>
        </Box>
        <Box
          sx={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: { xs: 2.5, sm: 4 },
            py: { xs: 3, sm: 4 },
          }}
        >
          <Box sx={{ width: "100%", maxWidth: formWidth }}>{children}</Box>
        </Box>
      </Box>
    </Box>
  );
};

export default AuthPage;
