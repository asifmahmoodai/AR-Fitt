import { ReactNode } from 'react';
import { Alert, Button, CircularProgress } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { useQuery } from 'react-query';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import RedirectionModal from './HomePage/redirectionModal';
import { RootState } from '../redux/rootReducer';
import dashboardService from '../services/dashboard.service';
import { bodyScanStatusKey, bodyScanStatusOptions } from '../utils/bodyScanStatus';
import { getCatalogueInterest, lastCatalogueInterest, normalizeCatalogueType } from '../utils/catalogueInterests';

export default function CatalogueScanGate({ children }: { children: ReactNode }) {
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const userId = useSelector((state: RootState) => state.signup.userDetails?.id || state.signup.guestDetails?.id);
  const skipped = location.state?.skippedBodyScan === true;
  const params = new URLSearchParams(location.search);
  const interest = getCatalogueInterest(lastCatalogueInterest(params.getAll('interest')));
  const menuCatalogue = location.pathname === '/home/catalogue';
  const selected = menuCatalogue || Boolean(interest || params.get('categoryId'));
  const type = interest?.type || normalizeCatalogueType(params.get('type'));
  const chooserPath = `/categoryPage?type=${type}`;
  const needsCheck = menuCatalogue && !skipped;
  const status = useQuery(
    bodyScanStatusKey(userId),
    () => dashboardService.hasSavedBodyScan(dispatch),
    { ...bodyScanStatusOptions, enabled: needsCheck }
  );

  if (!selected) return <Navigate to={chooserPath} replace />;
  if (!needsCheck || status.data === true) return <>{children}</>;
  if (status.isLoading || status.isFetching) return <CircularProgress aria-label="Checking your saved body scan" />;
  if (status.isError) return <Alert severity="error">Could not check your saved scan. <Button onClick={() => status.refetch()}>Retry</Button></Alert>;
  if (status.data === false) {
    const cataloguePath = `${location.pathname}${location.search}`;
    return (
      <>
        {children}
        <RedirectionModal
          open
          onClose={() => navigate(cataloguePath, { replace: true, state: { skippedBodyScan: true } })}
          onContinue={() => navigate('/signup', { replace: true, state: { cataloguePath } })}
        />
      </>
    );
  }
  return <>{children}</>;
}
