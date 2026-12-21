import { ReactNode, useState } from "react";
import { Box, IconButton, InputAdornment, TextField, TextFieldProps } from "@mui/material";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";

export const authFieldStyles = {
  "& .MuiOutlinedInput-root": {
    minHeight: 50,
    borderRadius: "10px",
    color: "#183534",
    fontFamily: "inherit",
    bgcolor: "#fff",
    "& fieldset": { borderColor: "#bac9c8" },
    "&:hover fieldset": { borderColor: "#708986" },
    "&.Mui-focused fieldset": { borderColor: "#0c6b64" },
    "&.Mui-error fieldset": { borderColor: "#b3261e" },
  },
  "& .MuiInputBase-input": { py: 1.5 },
  "& .MuiFormHelperText-root": { mx: 0, fontFamily: "inherit" },
};

export const authButtonStyles = {
  minHeight: 50,
  borderRadius: "10px",
  fontFamily: "inherit",
  fontSize: 14,
  fontWeight: 700,
  textTransform: "none",
  "&.MuiButton-contained": { bgcolor: "#07545a", "&:hover": { bgcolor: "#06474c" } },
  "&.MuiButton-outlined": {
    color: "#07545a",
    borderColor: "#a8c2bd",
    "&:hover": { borderColor: "#07545a", bgcolor: "#f2f8f6" },
  },
  "&.Mui-focusVisible": { outline: "2px solid #0c6b64", outlineOffset: 3 },
  "&.Mui-disabled": { bgcolor: "#e6eeed", color: "#526a67" },
};

export const authLinkStyles = { color: "#07545a", fontWeight: 700, fontFamily: "inherit" };

export const AuthField = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => (
  <Box sx={{ minWidth: 0 }}>
    <Box component="label" htmlFor={id} sx={{ display: "block", mb: 0.75, fontSize: 14, fontWeight: 600 }}>
      {label}
    </Box>
    {children}
  </Box>
);

type AuthTextFieldProps = Omit<TextFieldProps, "id" | "label" | "variant"> & { id: string; label: string };

export const AuthTextField = ({ label, id, ...props }: AuthTextFieldProps) => (
  <AuthField id={id} label={label}>
    <TextField {...props} id={id} variant="outlined" fullWidth sx={authFieldStyles} />
  </AuthField>
);

export const AuthPasswordField = ({ label, ...props }: AuthTextFieldProps) => {
  const [visible, setVisible] = useState(false);

  return (
    <AuthTextField
      {...props}
      label={label}
      type={visible ? "text" : "password"}
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton
              aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
              onClick={() => setVisible(!visible)}
              onMouseDown={(event) => event.preventDefault()}
              edge="end"
              size="small"
              sx={{ mr: 0, color: "#526f6a" }}
            >
              {visible ? <VisibilityOffOutlined fontSize="small" /> : <VisibilityOutlined fontSize="small" />}
            </IconButton>
          </InputAdornment>
        ),
      }}
    />
  );
};
