import { useEffect } from 'react';
import { Alert, Box, Button, CircularProgress, Grid, Stack, Typography } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueries, useQuery, UseQueryResult } from 'react-query';
import CategorySidebar from './components/categorySidebar';
import ItemCard from '../../../components/atomicComponents/ItemCard';
import { RootState } from '../../../redux/rootReducer';
import { setSelectedCategory } from '../../../redux/main/mainActions';
import dashboardService from '../../../services/dashboard.service';
import { catalogueTypes, getCatalogueInterest, jewelryCategories, lastCatalogueInterest, normalizeCatalogueType } from '../../../utils/catalogueInterests';

type Category = { id: string; name: string; type: string };
type CatalogueItem = { id: string; name: string };

function responseStatus(error: unknown) {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

function isMissingInventory(error: unknown) {
  return responseStatus(error) === 404;
}

const SuggestedItems = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const interestKey = lastCatalogueInterest(params.getAll('interest')) || '';
  const interest = getCatalogueInterest(interestKey);
  const type = interest?.type || normalizeCatalogueType(params.get('type'));
  const browseAll = params.get('view') === 'all';
  const curated = (type === 'Apparel' && (Boolean(interest) || !browseAll)) || (type === 'Glasses' && !browseAll);
  const selectedCategory = useSelector((state: RootState) => state.main.selectedCategory);
  const userDetails = useSelector((state: RootState) => state.signup.userDetails);
  const guestDetails = useSelector((state: RootState) => state.signup.guestDetails);
  const userId = userDetails?.id || guestDetails?.id;
  const categoryQueries = useQueries(catalogueTypes.map(kind => ({
    queryKey: ['catalogue-categories', kind, userId],
    queryFn: async (): Promise<Category[]> => {
      const { data } = await dashboardService.getCategories(kind.toLowerCase(), dispatch, userId);
      const list: Category[] = data?.message || [];
      return kind === 'Jewelry' ? list.filter(category => jewelryCategories.includes(category.name.trim().toLowerCase())) : list;
    },
    enabled: Boolean(userId),
    retry: (failures: number, error: unknown) => failures < 3 && !isMissingInventory(error),
  }))) as UseQueryResult<Category[], unknown>[];
  const categories: Record<string, Category[]> = {};
  catalogueTypes.forEach((kind, index) => {
    const list = categoryQueries[index].data;
    if (list?.length) categories[kind] = list;
  });
  const browsingInterest = Boolean(interest && !curated);
  const interestCategories = interest ? (categories[type] || []).filter(category =>
    !interest?.categories || interest.categories.includes(category.name.trim().toLowerCase())) : [];
  const requestedId = params.get('categoryId') || (selectedCategory?.type === type ? selectedCategory.category?.id : '');
  const category = categories[type]?.find(item => item.id === requestedId) || categories[type]?.[0];
  const categoryId = category?.id || '';
  const categoryName = category?.name || '';
  const activeCategories = categoryQueries[catalogueTypes.indexOf(type)];

  useEffect(() => {
    if (interest || !category) return;
    if (selectedCategory?.category?.id !== category.id || selectedCategory?.type !== type) {
      dispatch(setSelectedCategory({ type, category }));
    }
    const search = new URLSearchParams(location.search);
    if (search.get('categoryId') !== category.id || search.get('categoryName') !== category.name) {
      search.set('type', type); search.set('categoryId', category.id); search.set('categoryName', category.name);
      navigate(`${location.pathname}?${search}`, { replace: true, state: location.state });
    }
  }, [interest, category, type, selectedCategory, dispatch, location.pathname, location.search, location.state, navigate]);

  const inventory = useQuery(interest
    ? ['interest-products', interestKey, userId, curated, interestCategories.map(category => category.id)]
    : ['category-products', type, categoryId, userId, curated], async () => {
    if (interest && curated) return dashboardService.getInterestRecommendations(interestKey, dispatch);
    return curated
      ? dashboardService.getRecommendations(categoryId, dispatch)
      : dashboardService.getInventory(categoryId, dispatch, userId);
  }, {
    enabled: Boolean(userId && !browsingInterest && (interest || categoryId)), retry: false,
  });
  const status = responseStatus(inventory.error);
  const fallback = Boolean(interest && curated && inventory.isError &&
    (status === undefined || status === 400 || status === 404 || status >= 500));
  const showInterestCatalogue = browsingInterest || fallback;
  const usesCatalogue = !interest || showInterestCatalogue;
  const interestCatalogue = useQuery(['interest-catalogue', interestKey, userId, interestCategories.map(item => item.id)], async () => {
    const groups = await Promise.all(interestCategories.map(async category => {
      try {
        const { data } = await dashboardService.getInventory(category.id, dispatch, userId);
        const items: CatalogueItem[] = data?.message || [];
        if (interestKey === 'apparels-Pants') return items.filter(item => !/\b(?:jeans?|denim)\b/i.test(item.name));
        if (interestKey === 'apparels-Jeans' && !['jeans', 'denim jeans'].includes(category.name.trim().toLowerCase())) {
          return items.filter(item => /\b(?:jeans?|denim)\b/i.test(item.name));
        }
        return items;
      } catch (error) {
        if (isMissingInventory(error)) return [];
        throw error;
      }
    }));
    return Array.from(new Map(groups.flat().map(item => [item.id, item])).values());
  }, {
    enabled: Boolean(userId && showInterestCatalogue && interestCategories.length), retry: false,
  });
  const response = inventory.data?.data;
  const items = (showInterestCatalogue ? interestCatalogue.data : curated ? response?.data : response?.message) || [];
  const ranked = curated && !fallback && Boolean(response) && response?.view !== 'catalogue';
  const loading = (showInterestCatalogue ? interestCatalogue.isFetching : inventory.isFetching) || (usesCatalogue && activeCategories.isFetching);
  const categoryLoadFailed = usesCatalogue && activeCategories.isError && !isMissingInventory(activeCategories.error);
  const loadFailed = categoryLoadFailed || (showInterestCatalogue ? interestCatalogue.isError : inventory.isError);
  const chooseCategory = (category: Category, categoryType = category.type) => {
    const nextType = normalizeCatalogueType(categoryType);
    const search = new URLSearchParams(location.search);
    search.delete('interest');
    if (nextType !== type) search.delete('view');
    search.set('type', nextType); search.set('categoryId', category.id); search.set('categoryName', category.name);
    navigate(`${location.pathname}?${search}`, { state: location.state });
  };
  const chooseView = (all: boolean) => {
    const search = new URLSearchParams(location.search);
    if (all) search.set('view', 'all'); else search.delete('view');
    navigate(`${location.pathname}?${search}`, { state: location.state });
  };

  return <Grid container className="w-full flex max-mui_sm:flex-col max-mui_sm:gap-0 gap-4 pb-10">
    <CategorySidebar categories={categories} selectedCategory={interest ? undefined : selectedCategory} handleTypeCategory={nextType => {
      if (categories[nextType]?.length) chooseCategory(categories[nextType][0], nextType);
    }} handleCategory={(category, categoryType) => chooseCategory(category, categoryType)} />
    <Grid item xs={12} md={7} lg={8.5} className="p-0 m-0">
      <Stack spacing={2} sx={{ my: 3 }}>
        <Typography component="h1" variant="h4">{interest?.name || categoryName || type}</Typography>
        {(type === 'Glasses' || (!interest && type === 'Apparel')) && <Stack direction="row" spacing={1}>
          <Button variant={curated ? 'contained' : 'outlined'} onClick={() => chooseView(false)}>Top picks</Button>
          <Button variant={browseAll ? 'contained' : 'outlined'} onClick={() => chooseView(true)}>Browse all</Button>
        </Stack>}
        {ranked && <Typography color="text.secondary">{type === 'Glasses' ? 'Frame suggestions ranked using your saved colour recommendations.' : 'Up to four picks ranked using your saved size and colour recommendations.'}</Typography>}
        {ranked && response?.profile && <Typography variant="body2">{type === 'Glasses'
          ? `Saved colours: ${response.profile.colors?.join(', ') || 'None saved'}`
          : `Your scan: size ${response.profile.size}${response.profile.colors?.length ? ` · ${response.profile.colors.join(', ')}` : ''}`}</Typography>}
        {ranked && !loading && !loadFailed && response?.hasProfile === false && <Alert severity="info">
          {response.hasSavedScan
            ? 'Your saved scan has no fit recommendations for this category.'
            : <>
              {interest && type !== 'Glasses' ? 'Complete a body scan to get personal picks.' : 'Complete a body scan to get personal picks, or choose Browse all to explore the collection.'}
              <Button onClick={() => navigate('/signup', { state: { cataloguePath: `${location.pathname}${location.search}` } })}>Take a body photo</Button>
            </>}
        </Alert>}
        {loading && <CircularProgress aria-label="Loading suggestions" />}
        {loadFailed && <Alert severity="error">Unable to load these products. <Button onClick={() => categoryLoadFailed ? activeCategories.refetch() : showInterestCatalogue ? interestCatalogue.refetch() : inventory.refetch()}>Retry</Button></Alert>}
      </Stack>
      {!loading && !loadFailed && <Grid container gap={2} className="flex flex-wrap w-full max-mui_md:justify-center">
        {items.length ? items.map((item: any) => <Grid item key={item.id} className="w-[100%] mui_sm:w-[45%] mui_md:w-[48%] mui_lg:w-[32%] min-h-[320px]">
          {ranked ? <Box sx={{ height: 400 }}><ItemCard item={item} /></Box> : <ItemCard item={item} />}
          {ranked && item.matchReasons?.length > 0 && <Box sx={{ px: 1, py: 2 }}><Typography variant="body2" color="text.secondary">{item.matchReasons.join(' · ')}</Typography></Box>}
        </Grid>) : !interest && !categoryId ? <p>No {type.toLowerCase()} products are currently available.</p>
          : ranked ? response?.hasProfile && <Alert severity="info">No strong matches are available in this category for your scan.{(!interest || type === 'Glasses') && ' Choose Browse all to see other options.'}</Alert>
          : interest ? <p>No products are currently available for {interest.name}.</p>
          : <p>Oops, Currently there are no items for the selected category</p>}
      </Grid>}
    </Grid>
  </Grid>;
};

export default SuggestedItems;
