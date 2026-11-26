import { useEffect } from 'react';
import { Alert, Box, Button, CircularProgress, Grid, Stack, Typography } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from 'react-query';
import CategorySidebar from './components/categorySidebar';
import ItemCard from '../../../components/atomicComponents/ItemCard';
import { RootState } from '../../../redux/rootReducer';
import { setSelectedCategory } from '../../../redux/main/mainActions';
import { setCurrentForm } from '../../../redux/signup/SignupActions';
import CONSTANTS from '../../../utils/constants/CONSTANTS';
import dashboardService from '../../../services/dashboard.service';

const SuggestedItems = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const type = params.get('type')?.toLowerCase() === 'cosmetics' ? 'Cosmetics' : 'Apparel';
  const browseAll = params.get('view') === 'all';
  const curated = type === 'Apparel' && !browseAll;
  const selectedCategory = useSelector((state: RootState) => state.main.selectedCategory);
  const userDetails = useSelector((state: RootState) => state.signup.userDetails);
  const guestDetails = useSelector((state: RootState) => state.signup.guestDetails);
  const userId = userDetails?.id || guestDetails?.id;
  const apparel = useQuery(['getCategories', 'apparel', userId], () => dashboardService.getCategories('apparel', dispatch, userId), { enabled: Boolean(userId) });
  const cosmetics = useQuery(['getCategories', 'cosmetics', userId], () => dashboardService.getCategories('cosmetics', dispatch, userId), { enabled: Boolean(userId) });
  const categories: Record<string, any[]> = {};
  if (apparel.data?.data?.message?.length) categories.Apparel = apparel.data.data.message;
  if (cosmetics.data?.data?.message?.length) categories.Cosmetics = cosmetics.data.data.message;
  const categoryId = params.get('categoryId') || (selectedCategory?.type === type ? selectedCategory.category?.id : '') || '';
  const categoryName = params.get('categoryName') || categories[type]?.find(c => c.id === categoryId)?.name || (selectedCategory?.category?.id === categoryId ? selectedCategory.category?.name : '') || '';

  useEffect(() => {
    const list = type === 'Apparel' ? apparel.data?.data?.message : cosmetics.data?.data?.message;
    if (!Array.isArray(list) || !list.length) return;
    const category = list.find(c => c.id === categoryId) || list[0];
    if (selectedCategory?.category?.id !== category.id || selectedCategory?.type !== type) {
      dispatch(setSelectedCategory({ type, category }));
    }
    const search = new URLSearchParams(location.search);
    if (search.get('categoryId') !== category.id || search.get('categoryName') !== category.name) {
      search.set('type', type); search.set('categoryId', category.id); search.set('categoryName', category.name);
      navigate(`${location.pathname}?${search}`, { replace: true });
    }
  }, [apparel.data, cosmetics.data, categoryId, type, selectedCategory, dispatch, location.pathname, location.search, navigate]);

  const inventory = useQuery(['category-products', categoryId, userId, curated], () => curated
    ? dashboardService.getRecommendations(categoryId, dispatch)
    : dashboardService.getInventory(categoryId, dispatch, userId), {
    enabled: Boolean(categoryId && userId), retry: false,
  });
  const response = inventory.data?.data;
  const items = (curated ? response?.data : response?.message) || [];
  const chooseCategory = (category: any, categoryType = category.type) => {
    const nextType = categoryType?.toLowerCase() === 'cosmetics' ? 'Cosmetics' : 'Apparel';
    const search = new URLSearchParams(location.search);
    search.set('type', nextType); search.set('categoryId', category.id); search.set('categoryName', category.name);
    navigate(`${location.pathname}?${search}`);
  };
  const chooseView = (all: boolean) => {
    const search = new URLSearchParams(location.search);
    if (all) search.set('view', 'all'); else search.delete('view');
    navigate(`${location.pathname}?${search}`);
  };

  return <Grid container className="w-full flex max-mui_sm:flex-col max-mui_sm:gap-0 gap-4 pb-10">
    <CategorySidebar categories={categories} handleTypeCategory={nextType => {
      if (categories[nextType]?.length) chooseCategory(categories[nextType][0], nextType);
    }} handleCategory={category => chooseCategory(category)} />
    <Grid item xs={12} md={7} lg={8.5} className="p-0 m-0">
      <Stack spacing={2} sx={{ my: 3 }}>
        <Typography component="h1" variant="h4">{categoryName || type}</Typography>
        {type === 'Apparel' && <Stack direction="row" spacing={1}>
          <Button variant={curated ? 'contained' : 'outlined'} onClick={() => chooseView(false)}>Top picks</Button>
          <Button variant={browseAll ? 'contained' : 'outlined'} onClick={() => chooseView(true)}>Browse all</Button>
        </Stack>}
        {curated && <Typography color="text.secondary">Up to four picks ranked using your saved size and colour recommendations.</Typography>}
        {curated && response?.profile && <Typography variant="body2">Your scan: size {response.profile.size}{response.profile.colors?.length ? ` · ${response.profile.colors.join(', ')}` : ''}</Typography>}
        {curated && response?.hasProfile === false && <Alert severity="info">
          Complete a body scan to get personal picks, or choose Browse all to explore the collection.
          <Button onClick={() => {
            dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BODY_SCANNING));
            navigate('/signup');
          }}>Take a body photo</Button>
        </Alert>}
        {inventory.isFetching && <CircularProgress aria-label="Loading suggestions" />}
        {inventory.isError && <Alert severity="error">Unable to load these products. <Button onClick={() => inventory.refetch()}>Retry</Button></Alert>}
      </Stack>
      {!inventory.isFetching && !inventory.isError && <Grid container gap={2} className="flex flex-wrap w-full max-mui_md:justify-center">
        {items.length ? items.map((item: any) => <Grid item key={item.id} className="w-[100%] mui_sm:w-[45%] mui_md:w-[48%] mui_lg:w-[32%] min-h-[320px]">
          {curated ? <Box sx={{ height: 400 }}><ItemCard item={item} /></Box> : <ItemCard item={item} />}
          {curated && item.matchReasons?.length > 0 && <Box sx={{ px: 1, py: 2 }}><Typography variant="body2" color="text.secondary">{item.matchReasons.join(' · ')}</Typography></Box>}
        </Grid>) : curated ? response?.hasProfile && <Alert severity="info">No strong matches are available in this category for your scan. Choose Browse all to see other options.</Alert>
          : <p>Oops, Currently there are no items for the selected category</p>}
      </Grid>}
    </Grid>
  </Grid>;
};

export default SuggestedItems;
