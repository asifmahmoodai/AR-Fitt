import { Grid } from "@mui/material";
import { setInterestCategory } from "../../redux/signup/SignupActions";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { getCatalogueInterest, interestCataloguePath } from "../../utils/catalogueInterests";
import categories from "./categories.json";

const plainButtonStyle = {
  background: "none",
  border: 0,
  padding: 0,
  font: "inherit",
  color: "inherit",
  cursor: "pointer",
};

const CategoryPage: React.FC = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const openCategory = (key: string) => {
    const path = interestCataloguePath(key);
    if (!path) return;
    dispatch(setInterestCategory([key]));
    navigate(path);
  };

  return (
    <Grid
      container
      direction="row"
      xs={12}
      className="w-screen h-screen flex flex-row justify-center pt-4 overflow-auto"
    >
      <Grid className="font-Montserrat font-bold xs:text-2xl md:text-3xl text-primary flex justify-center items-center w-[100%]">
        Choose Your Interests
      </Grid>
      <Grid className="font-Montserrat font-bold text-xl text-primary opacity-50 flex justify-center text-center">
        Choose one category you are interested in
      </Grid>
      <Grid container className="mt-6">
        {Object.entries(categories).map(
          ([categoryName, items]) => (
            <Grid
              item
              xs={12}
              key={categoryName}
              className="w-full flex flex-wrap justify-center"
            >
              {items.map((item) => {
                const key = `${categoryName}-${item.name}`;

                return (
                  <div key={key} className="flex justify-center items-center pl-6">
                    <button
                      type="button"
                      className={categoryName === "accessories" ? "relative" : undefined}
                      style={plainButtonStyle}
                      onClick={() => openCategory(key)}
                    >
                      <img
                        src={item.image}
                        alt={getCatalogueInterest(key)?.name || item.name}
                        className="rounded-full border-solid border-4 border-transparent xs:h-[100px] md:h-[200px]"
                      />
                      {categoryName === "accessories" && <span aria-hidden="true" className="absolute inset-1 flex items-center justify-center rounded-full bg-black/[.35] font-Montserrat font-bold text-white xs:text-sm md:text-xl">{item.name}</span>}
                    </button>
                  </div>
                );
              })}
            </Grid>
          )
        )}
      </Grid>
    </Grid>
  );
};
export default CategoryPage;
