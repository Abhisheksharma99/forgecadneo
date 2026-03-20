/**
 * SEO Component — Dynamic meta tags for each page
 * Uses react-helmet-async for SSR-compatible head management.
 */
import { Helmet } from 'react-helmet-async';

interface SEOProps {
  title?: string;
  description?: string;
  keywords?: string;
  url?: string;
  image?: string;
  type?: string;
  noindex?: boolean;
  structuredData?: Record<string, unknown>;
}

const SITE_NAME = 'ForgeCadNeo';
const DEFAULT_TITLE = 'ForgeCadNeo - AI-Powered CAD Reconstruction Engine';
const DEFAULT_DESCRIPTION =
  'Transform 2D engineering drawings and text prompts into parametric 3D CAD models using multi-model AI. Generate STEP, STL, and IGES files in under 30 seconds.';
const DEFAULT_IMAGE = 'https://forgecadneo.com/og-image.png';
const BASE_URL = 'https://forgecadneo.com';

export function SEO({
  title,
  description = DEFAULT_DESCRIPTION,
  keywords,
  url,
  image = DEFAULT_IMAGE,
  type = 'website',
  noindex = false,
  structuredData,
}: SEOProps) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : DEFAULT_TITLE;
  const canonicalUrl = url ? `${BASE_URL}${url}` : BASE_URL;

  return (
    <Helmet>
      {/* Primary Meta Tags */}
      <title>{fullTitle}</title>
      <meta name="title" content={fullTitle} />
      <meta name="description" content={description} />
      {keywords && <meta name="keywords" content={keywords} />}
      {noindex ? (
        <meta name="robots" content="noindex, nofollow" />
      ) : (
        <meta name="robots" content="index, follow" />
      )}

      {/* Canonical URL */}
      <link rel="canonical" href={canonicalUrl} />

      {/* Open Graph */}
      <meta property="og:type" content={type} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={image} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="en_US" />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />

      {/* Structured Data */}
      {structuredData && (
        <script type="application/ld+json">
          {JSON.stringify(structuredData)}
        </script>
      )}
    </Helmet>
  );
}
