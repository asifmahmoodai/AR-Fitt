import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Grid, Stack, Typography } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../redux/rootReducer';
import { Link as RouterLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from 'react-query';
import CameraPopUp from '../../components/cameraPopUp';
import HomeNavbar from '../../components/HomePage/homeNavbar';
import ImageSlider from '../../components/atomicComponents/imageSlider';
import 'react-image-gallery/styles/css/image-gallery.css';
import AddToCartButton from '../../components/atomicComponents/AddToCartButton';
import { addToCart } from '../../redux/cart/cartActions';
import FacebookIcon from '@mui/icons-material/Facebook';
import TwitterIcon from '@mui/icons-material/Twitter';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { getCatalogFit } from '../../utils/catalogFit';
import { getProductImageUrl } from '../../utils/productImage';
import { productPath } from '../../utils/productLink';
import { getPersonalTryOnAccess } from '../../services/tryOn.service';
import { getPublicProduct } from '../../services/product.service';

const outfitBottomKey = 'arfitt.outfitBottomId';
const apparelSizes: Record<string, string> = {
  XS: 'XS', EXTRASMALL: 'XS', S: 'S', SMALL: 'S', M: 'M', MEDIUM: 'M', L: 'L', LARGE: 'L',
  XL: 'XL', EXTRALARGE: 'XL', XXL: 'XXL', '2XL': 'XXL', EXTRAEXTRALARGE: 'XXL',
};

function standardSize(value: unknown) {
  if (typeof value !== 'string') return undefined;
  return apparelSizes[value.toUpperCase().replace(/[^A-Z0-9]/g, '')];
}

const ItemDescription = () => {
  const dispatch = useDispatch();
  const scanSize = useSelector((state: RootState) => {
    const { userDetails, guestDetails } = state.signup;
    return (userDetails?.id ? userDetails : guestDetails)?.recommendedSize;
  });
  const navigate = useNavigate();
  const location = useLocation();
  const accessRequest = useRef<AbortController>();
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [tryOnError, setTryOnError] = useState('');
  const { productId } = useParams();
  const [searchParams] = useSearchParams();
  // Keep previously shared /home/item?itemId= links working as well.
  const itemId = productId || searchParams.get('itemId') || '';
  const query = useQuery(['public-product', itemId], () => getPublicProduct(itemId), {
    enabled: Boolean(itemId), retry: false,
  });
  const product = query.data;
  const productPhotos = useMemo(() => product?.itemImagesURLs
    ?.map(image => getProductImageUrl(image.imageURL))
    .filter((url): url is string => Boolean(url)) ?? [], [product]);
  const modelUrl = product?.garmentModelUrl?.trim();
  const fit = getCatalogFit(product?.categoryName, product?.name) ?? (modelUrl ? 'top' : undefined);
  const estimatedSize = fit === 'top' || fit === 'dress' ? standardSize(scanSize) : undefined;
  const estimatedOption = estimatedSize
    ? product?.itemSizes?.find(option => standardSize(option.size) === estimatedSize)
    : undefined;
  const bottomFit = fit === 'pants' || fit === 'shorts' || fit === 'skirt';
  const [savedBottomId, setSavedBottomId] = useState(() => sessionStorage.getItem(outfitBottomKey));
  const [tryOutfit, setTryOutfit] = useState(false);
  const savedBottomQuery = useQuery(['public-product', savedBottomId], () => getPublicProduct(savedBottomId!), {
    enabled: fit === 'top' && Boolean(savedBottomId), retry: false,
  });
  const savedBottom = savedBottomQuery.data;
  const savedBottomFit = getCatalogFit(savedBottom?.categoryName, savedBottom?.name);
  const bottomPhotos = useMemo(() => savedBottom?.itemImagesURLs
    ?.map(image => getProductImageUrl(image.imageURL))
    .filter((url): url is string => Boolean(url)) ?? [], [savedBottom]);
  const canPair = Boolean(savedBottom && bottomPhotos.length &&
    (savedBottomFit === 'pants' || savedBottomFit === 'shorts' || savedBottomFit === 'skirt'));
  const [liveProduct, setLiveProduct] = useState<string>();
  const supported = productPhotos.length > 0;
  const [addedToCart, setAddedToCart] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const images = productPhotos.length ? productPhotos : ['/assets/images/placeHolderImage.jpeg'];
  const shareUrl = product ? new URL(productPath(product.id), window.location.origin).href : '';

  useEffect(() => {
    setAddedToCart(false); setCopied(false); setCopyFailed(false); setLiveProduct(undefined);
    setCheckingAccess(false);
    setTryOnError('');
    return () => {
      accessRequest.current?.abort();
      accessRequest.current = undefined;
    };
  }, [itemId]);

  async function openTryOn(outfit: boolean) {
    if (!product || !supported || accessRequest.current) return;
    const controller = new AbortController();
    accessRequest.current = controller;
    setCheckingAccess(true);
    setTryOnError('');
    try {
      const access = await getPersonalTryOnAccess(controller.signal, true, true);
      if (controller.signal.aborted) return;
      if (access.outcome === 'subscribe') {
        navigate('/signup', { state: { showSubscriptionPlans: true, plansReturnTo: location.pathname + location.search } });
      } else if (access.outcome === 'sign_in') {
        navigate('/login');
      } else if (access.outcome === 'allowed') {
        setTryOutfit(outfit);
        setLiveProduct(product.id);
      } else {
        setTryOnError(access.outcome === 'verify' ? access.message : 'Live Try On is temporarily unavailable.');
      }
    } catch {
      if (!controller.signal.aborted) setTryOnError('Could not check Try On access. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        accessRequest.current = undefined;
        setCheckingAccess(false);
      }
    }
  }

  const handleAddToCart = () => {
    if (!product) return;
    dispatch(addToCart({ id: product.id, name: product.name, price: Number(product.price), quantity: 1 }));
    setAddedToCart(true);
  };
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true); setCopyFailed(false);
    } catch { setCopyFailed(true); }
  };
  const handleShare = (platform: string) => {
    const url = encodeURIComponent(shareUrl);
    const text = encodeURIComponent(`Check out ${product?.name} on ARFitt!`);
    const links: Record<string, string> = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      twitter: `https://twitter.com/intent/tweet?url=${url}&text=${text}`,
      whatsapp: `https://wa.me/?text=${text}%20${url}`,
    };
    window.open(links[platform], '_blank', 'noopener,noreferrer');
  };

  return <Box sx={{ minHeight: '100vh', bgcolor: 'white', overflowY: 'auto' }}>
    <Box className="px-6 md:px-8"><HomeNavbar /></Box>
    <Grid container className="flex flex-col gap-4 items-center px-6 py-10 max-w-[1440px] mx-auto">
      {query.isLoading && <CircularProgress aria-label="Loading product" />}
      {!itemId && <Alert severity="info">This link is missing a product. Please open the full product link.</Alert>}
      {query.isError && <Alert severity="error">{(query.error as Error).message}<Button onClick={() => query.refetch()}>Retry</Button></Alert>}
      {product && <>
        {addedToCart && <Alert severity="success">Added to your cart. <Button component={RouterLink} to="/cart">View cart</Button><Button component={RouterLink} to="/checkout">Checkout</Button></Alert>}
        {copied && <Alert severity="success">Product link copied.</Alert>}
        {copyFailed && <Alert severity="info">Copy this product link: <a href={shareUrl}>{shareUrl}</a></Alert>}
        <Grid container spacing={4}>
          <Grid item xs={12} md={5}><ImageSlider key={product.id} images={images} /></Grid>
          <Grid item xs={12} md={7}>
            <Stack spacing={3}>
              <Box>
                <Typography className="font-Montserrat text-lg" color="text.secondary">{product.brand}</Typography>
                <Typography component="h1" className="font-Montserrat" variant="h4">{product.name}</Typography>
              </Box>
              {product.description && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{product.description}</Typography>}
              <Typography variant="h6" fontWeight={700}>{product.price} {product.currency}</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <Button variant="contained" disabled={!supported || checkingAccess}
                  aria-describedby={supported ? undefined : 'try-on-availability'}
                  onClick={() => void openTryOn(false)}>Try on!</Button>
                {bottomFit && supported && <Button variant="outlined" onClick={() => {
                  sessionStorage.setItem(outfitBottomKey, product.id);
                  setSavedBottomId(product.id);
                }}>{savedBottomId === product.id ? 'Saved for outfit' : 'Save for outfit'}</Button>}
                {fit === 'top' && canPair && <Button variant="outlined" disabled={!supported || checkingAccess}
                  onClick={() => void openTryOn(true)}>
                  Try on outfit
                </Button>}
                <AddToCartButton onClick={handleAddToCart}>Add to Cart</AddToCartButton>
              </Stack>

              {bottomFit && savedBottomId === product.id && <Typography variant="body2" color="text.secondary">
                Open a shirt to try it on with these bottoms.
              </Typography>}
              {fit === 'top' && savedBottomId && <Stack direction="row" alignItems="center" spacing={1}>
                <Typography variant="body2" color="text.secondary">
                  {canPair ? ('Saved bottoms: ' + savedBottom?.name) : savedBottomQuery.isLoading
                    ? 'Loading saved bottoms...' : 'Saved bottoms are unavailable.'}
                </Typography>
                <Button onClick={() => {
                  sessionStorage.removeItem(outfitBottomKey);
                  setSavedBottomId(null);
                }}>Clear</Button>
              </Stack>}
              {tryOnError && <Alert severity="warning">{tryOnError}</Alert>}
              {!supported && <Typography id="try-on-availability" variant="body2" color="text.secondary" role="status">
                Try On needs a saved product photo.
              </Typography>}
              {Boolean(product.itemSizes?.length) && (
                <Box>
                  <Typography gutterBottom>Available sizes</Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {product.itemSizes?.map(size => <Chip key={size.id} label={size.size}
                      color={size.id === estimatedOption?.id ? 'primary' : 'default'} variant="outlined" />)}
                  </Stack>
                  {estimatedSize && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {estimatedOption
                        ? `Estimated size: ${estimatedOption.size}. Check the brand's measurements before ordering.`
                        : `Your estimated size is ${estimatedSize}. This product does not list that size.`}
                    </Typography>
                  )}
                </Box>
              )}
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={handleCopy}>Copy link</Button>
                <Button variant="outlined" aria-label="Share on Facebook" onClick={() => handleShare('facebook')}><FacebookIcon /></Button>
                <Button variant="outlined" aria-label="Share on Twitter" onClick={() => handleShare('twitter')}><TwitterIcon /></Button>
                <Button variant="outlined" aria-label="Share on WhatsApp" onClick={() => handleShare('whatsapp')}><WhatsAppIcon /></Button>
              </Stack>
            </Stack>
          </Grid>
        </Grid>
        {liveProduct === product.id && supported && (
          <CameraPopUp key={product.id} open cloudProductId={product.id} photos={productPhotos} fit={fit}
            productCategory={product.categoryName} bottomPhotos={tryOutfit ? bottomPhotos : undefined}
            productName={tryOutfit ? product.name + ' outfit' : product.name}
            onClose={() => setLiveProduct(undefined)} />
        )}
      </>}
    </Grid>
  </Box>;
};

export default ItemDescription;
