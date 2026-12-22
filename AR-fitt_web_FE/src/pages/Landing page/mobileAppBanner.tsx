import { AndroidRounded, Apple, ArrowOutwardRounded } from "@mui/icons-material";
import { Box, Button, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";

const downloadButton = {
  minHeight: 64,
  width: { xs: "100%", sm: 208 },
  px: 2,
  gap: 1.25,
  justifyContent: "flex-start",
  borderRadius: 3,
  border: "1px solid",
  borderColor: "#264f50",
  bgcolor: "#142e2f",
  color: "#fff",
  textAlign: "left",
  textTransform: "none",
  boxShadow: "0 4px 10px #142e2f26",
  "&:hover": { bgcolor: "#214849" },
  "&.Mui-focusVisible": { outline: "2px solid #fff", outlineOffset: 2 },
  "&.Mui-disabled": {
    bgcolor: "#f2f8f8",
    color: "#385c5e",
    borderColor: "#b7cdce",
    boxShadow: "none",
  },
} as const;

const MobileAppBanner = () => (
  <Box component="section" aria-labelledby="mobile-app-title" sx={{ px: { xs: 2, sm: 4 }, py: { xs: 4, md: 6 } }}>
    <Box sx={{
      mx: "auto",
      maxWidth: 856,
      p: { xs: 3, sm: 4, md: 5 },
      borderRadius: { xs: 4, md: 6 },
      border: "1px solid #9dbebf",
      background: "linear-gradient(135deg, #e7f2f2 0%, #c6e0e1 58%, #a9cecf 100%)",
      color: "#142e2f",
    }}>
      <Typography id="mobile-app-title" component="h2" sx={{
        fontFamily: "Montserrat, sans-serif",
        fontSize: { xs: "1.65rem", sm: "2rem", md: "2.35rem" },
        fontWeight: 750,
        lineHeight: 1.18,
        letterSpacing: "-0.035em",
      }}>
        Transform Your Wardrobe with a Swipe!
      </Typography>
      <Typography sx={{ mt: 1.5, mb: 3, fontFamily: "Montserrat, sans-serif", color: "#29494a" }}>
        Explore new styles and try them on with the ARFitt mobile app.
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Button component={Link} to="/download-app" sx={downloadButton}>
          <AndroidRounded aria-hidden="true" sx={{ fontSize: 27 }} />
          <Stack sx={{ lineHeight: 1.25, flexGrow: 1 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 500 }}>Download for</Box>
            <Box component="span" sx={{ fontSize: 16, fontWeight: 700 }}>Android</Box>
          </Stack>
          <ArrowOutwardRounded aria-hidden="true" sx={{ fontSize: 16 }} />
        </Button>
        <Button component={Link} to="/download-app/iphone" sx={downloadButton}>
          <Apple aria-hidden="true" sx={{ fontSize: 27 }} />
          <Stack sx={{ lineHeight: 1.25, flexGrow: 1 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 500 }}>Download for</Box>
            <Box component="span" sx={{ fontSize: 16, fontWeight: 700 }}>iPhone</Box>
          </Stack>
          <ArrowOutwardRounded aria-hidden="true" sx={{ fontSize: 16 }} />
        </Button>
      </Stack>
    </Box>
  </Box>
);

export default MobileAppBanner;
