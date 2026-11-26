import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Grid, Stack, Typography } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from 'react-query';
import { RootState } from '../../redux/rootReducer';
import CameraPopUp from '../../components/cameraPopUp';
import HomeNavbar from '../../components/HomePage/homeNavbar';
import ImageSlider from '../../components/atomicComponents/imageSlider';
import 'react-image-gallery/styles/css/image-gallery.css';
import { setOpenCameraModule } from '../../redux/main/mainActions';
import AddToCartButton from '../../components/atomicComponents/AddToCartButton';
import { addToCart } from '../../redux/cart/cartActions';
import FacebookIcon from '@mui/icons-material/Facebook';
import TwitterIcon from '@mui/icons-material/Twitter';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { getProductImageUrl } from '../../utils/productImage';
import { productPath } from '../../utils/productLink';
import { getPublicProduct } from '../../services/product.service';

const ItemDescription = () => {
  const dispatch = useDispatch();
  const { productId } = useParams();
  const [searchParams] = useSearchParams();
  // Keep previously shared /home/item?itemId= links working as well.
  const itemId = productId || searchParams.get('itemId') || '';
  const query = useQuery(['public-product', itemId], () => getPublicProduct(itemId), {
    enabled: Boolean(itemId), retry: false,
  });
  const product = query.data;
  const openCameraModule = useSelector((state: RootState) => state.main.openCameraModule);
  const [addedToCart, setAddedToCart] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const images = useMemo(() => {
    const urls = product?.itemImagesURLs?.map(image => getProductImageUrl(image.imageURL)).filter((url): url is string => Boolean(url));
    return urls?.length ? urls : ['/assets/images/placeHolderImage.jpeg'];
  }, [product]);
  const shareUrl = product ? new URL(productPath(product.id), window.location.origin).href : '';

  useEffect(() => {
    setAddedToCart(false); setCopied(false); setCopyFailed(false);
    return () => { dispatch(setOpenCameraModule(false)); };
  }, [dispatch, itemId]);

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
                <Button variant="contained" onClick={() => dispatch(setOpenCameraModule(true))}>Try on!</Button>
                <AddToCartButton onClick={handleAddToCart}>Add to Cart</AddToCartButton>
              </Stack>
              {Boolean(product.itemSizes?.length) && <Box><Typography gutterBottom>Available sizes</Typography><Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>{product.itemSizes?.map(size => <Chip key={size.id} label={size.size} variant="outlined" />)}</Stack></Box>}
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={handleCopy}>Copy link</Button>
                <Button variant="outlined" aria-label="Share on Facebook" onClick={() => handleShare('facebook')}><FacebookIcon /></Button>
                <Button variant="outlined" aria-label="Share on Twitter" onClick={() => handleShare('twitter')}><TwitterIcon /></Button>
                <Button variant="outlined" aria-label="Share on WhatsApp" onClick={() => handleShare('whatsapp')}><WhatsAppIcon /></Button>
              </Stack>
            </Stack>
          </Grid>
        </Grid>
        {openCameraModule && <CameraPopUp open={openCameraModule} lensId={product.lensId} onClose={() => dispatch(setOpenCameraModule(false))} />}
      </>}
    </Grid>
  </Box>;
};

export default ItemDescription;
