import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded";
import { InputAdornment } from "@mui/material";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DateValidationError } from "@mui/x-date-pickers/models";
import dayjs, { Dayjs } from "dayjs";
import { authFieldStyles } from "./authFormFields";

interface AuthBirthDateFieldProps {
  id: string;
  value: Dayjs | null;
  error: DateValidationError;
  disabled?: boolean;
  onChange: (value: Dayjs | null) => void;
  onError: (error: DateValidationError) => void;
}

const oldestBirthDate = dayjs(new Date("0001-01-01T00:00:00"));

const calendarStyles = {
  maxWidth: "calc(100vw - 24px)",
  borderRadius: "18px",
  border: "1px solid #d8e6e3",
  boxShadow: "0 16px 48px rgba(16, 46, 43, 0.22)",
  color: "#183534",
  "& .MuiDateCalendar-root, & .MuiYearCalendar-root, & .MuiMonthCalendar-root": {
    width: "min(320px, calc(100vw - 26px))",
  },
  "& .MuiYearCalendar-root": {
    scrollbarWidth: "thin",
    scrollbarColor: "#adc5bf transparent",
  },
  "& .MuiPickersToolbar-root": { bgcolor: "#edf7f4" },
  "& .MuiPickersCalendarHeader-label, & .MuiPickersToolbar-root .MuiTypography-root": {
    fontFamily: "Montserrat, sans-serif",
    fontWeight: 600,
  },
  "& .MuiPickersDay-root, & .MuiPickersMonth-monthButton, & .MuiPickersYear-yearButton": {
    borderRadius: "10px",
    "&:hover, &:focus-visible": { bgcolor: "#edf7f4" },
    "&.Mui-selected, &.Mui-selected:hover, &.Mui-selected:focus": {
      bgcolor: "#07545a",
      color: "#fff",
    },
  },
  "& .MuiDialogActions-root .MuiButton-root": {
    color: "#07545a",
    fontWeight: 600,
    textTransform: "none",
  },
};

const AuthBirthDateField = ({ id, value, error, disabled, onChange, onError }: AuthBirthDateFieldProps) => {
  const latestBirthDate = dayjs().subtract(10, "year").endOf("year");

  return (
    <LocalizationProvider
      dateAdapter={AdapterDayjs}
      localeText={{ datePickerToolbarTitle: "Date of birth" }}
    >
      <DatePicker
        value={value}
        onChange={onChange}
        onError={onError}
        minDate={oldestBirthDate}
        maxDate={latestBirthDate}
        openTo="year"
        views={["year", "month", "day"]}
        format="DD/MM/YYYY"
        disabled={disabled}
        slots={{ openPickerIcon: CalendarMonthRounded }}
        slotProps={{
          textField: {
            id,
            required: true,
            fullWidth: true,
            helperText: error ? "Enter a valid date of birth." : undefined,
            sx: authFieldStyles,
          },
          field: {
            InputProps: {
              endAdornment: (
                <InputAdornment position="end" sx={{ color: "#07545a" }}>
                  <CalendarMonthRounded />
                </InputAdornment>
              ),
            },
          },
          openPickerButton: { sx: { color: "#07545a" } },
          popper: {
            placement: "bottom-end",
            "aria-label": "Choose date of birth",
            modifiers: [{ name: "offset", options: { offset: [0, 8] } }],
          },
          desktopPaper: { sx: calendarStyles },
          dialog: { sx: { "& .MuiDialog-paper": { minWidth: 0 } } },
          mobilePaper: { sx: { ...calendarStyles, m: 1.5 } },
        }}
      />
    </LocalizationProvider>
  );
};

export default AuthBirthDateField;
