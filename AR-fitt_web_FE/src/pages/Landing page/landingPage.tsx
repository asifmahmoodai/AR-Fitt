import HeroSection from "./heroSection";
import FeaturesSection from "./featuresSection";
import HowItWorksSection from "./howItWorksSection";
import MobileAppBanner from "./mobileAppBanner";
import Footer from "../../components/footer";
import Navbar from "../../components/navBar/navbar";

const LandingPage: React.FC<{}> = () => {
  return (
    <div className="relative">
      <Navbar />
      {/* Hero section */}
      <HeroSection />
      {/* Features section */}
      <FeaturesSection />
      {/* How it works Section */}
      <HowItWorksSection />
      <MobileAppBanner />
      <Footer />
    </div>
  );
};
export default LandingPage;
