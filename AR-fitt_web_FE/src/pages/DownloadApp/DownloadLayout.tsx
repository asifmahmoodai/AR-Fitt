import { ReactNode } from "react";
import { Alert, Box, Button, Container, Paper, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import Navbar from "../../components/navBar/navbar";
import Footer from "../../components/footer";

export interface InstallStep {
  label: string;
  description: string;
  icon: ReactNode;
}

interface DownloadLayoutProps {
  platform: string;
  icon: ReactNode;
  actionLabel: string;
  href?: string;
  fileName?: string;
  status: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  steps: InstallStep[];
}

export default function DownloadLayout({
  platform, icon, actionLabel, href, fileName, status, loading, error, onRetry, steps,
}: DownloadLayoutProps) {
  const downloadHref = !loading && !error ? href : undefined;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100vh", bgcolor: "#f9fafb" }}>
      <Navbar />
      <Container component="main" maxWidth="md" sx={{ flexGrow: 1, pt: { xs: 8, md: 12 }, pb: 6 }}>
        <Box sx={{ textAlign: "center", mb: { xs: 4, md: 6 } }}>
          <Typography component="h1" variant="h3" sx={{
            color: "#1f2937", fontFamily: "Montserrat, sans-serif", fontWeight: 700,
            fontSize: { xs: "2rem", sm: "2.5rem", md: "3rem" }, mb: 2,
          }}>
            Get ARFitt for {platform}
          </Typography>
          <Button
            component="a"
            href={downloadHref}
            download={downloadHref ? fileName : undefined}
            disabled={!downloadHref}
            variant="contained"
            size="large"
            startIcon={icon}
            sx={{ bgcolor: "#000", color: "#fff", px: 4, py: 1.5, borderRadius: "50px",
              textTransform: "none", fontSize: "1.1rem", "&:hover": { bgcolor: "#333" } }}
          >
            {actionLabel}
          </Button>
          {!error && (
            <Typography variant="body2" color="text.secondary" role="status" sx={{ mt: 1.5 }}>
              {loading ? "Checking app availability..." : status}
            </Typography>
          )}
          {error && (
            <Alert severity="error" sx={{ mt: 2, textAlign: "left" }}
              action={<Button color="inherit" onClick={onRetry}>Retry</Button>}>
              Unable to check the app download. Please try again.
            </Alert>
          )}
          {!loading && !error && !downloadHref && (
            <Button component={Link} to="/" sx={{ mt: 1, textTransform: "none" }}>Continue on the web</Button>
          )}
        </Box>
        <Paper variant="outlined" component="section" aria-labelledby="installation-guide"
          sx={{ p: { xs: 3, md: 4 }, borderRadius: 5, borderColor: "#e6ebef", textAlign: "center" }}>
          <Typography id="installation-guide" component="h2" variant="h5"
            sx={{ color: "#1f2937", fontFamily: "Montserrat, sans-serif", fontWeight: 600, mb: 3 }}>
            Installation Guide
          </Typography>
          <Box component="ol" sx={{
            display: "grid", gap: 2, m: 0, p: 0, listStyle: "none",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
          }}>
            {steps.map((step, index) => (
              <Box component="li" key={step.label} sx={{ p: 1 }}>
                <Box aria-hidden="true" sx={{
                  width: 64, height: 64, mx: "auto", mb: 1.5, display: "grid", placeItems: "center",
                  borderRadius: "50%", bgcolor: "#edf4f4", color: "#467476", "& svg": { fontSize: 30 },
                }}>
                  {step.icon}
                </Box>
                <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 600, mb: 0.75 }}>
                  {index + 1}. {step.label}
                </Typography>
                <Typography variant="body2" color="text.secondary">{step.description}</Typography>
              </Box>
            ))}
          </Box>
        </Paper>
      </Container>
      <Footer />
    </Box>
  );
}
