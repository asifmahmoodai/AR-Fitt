-- Correct the seeded frock while leaving custom catalog records intact.
INSERT INTO public.inventory_category (id, name, type, created_at, modified_at)
SELECT 'b557a413-48f7-4ffd-8de7-c5cc93117d52', 'Dresses', 'apparel', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM public.inventory_item WHERE id = 'aec77d9e-c1d0-4678-82b2-60c6f33531ae' AND name = 'V-neck Shirt')
  AND NOT EXISTS (SELECT 1 FROM public.inventory_category WHERE lower(name) = 'dresses' AND lower(type) = 'apparel')
ON CONFLICT (id) DO NOTHING;

UPDATE public.inventory_item
SET name = 'V-Neck Frock',
    category_id = (
      SELECT id FROM public.inventory_category
      WHERE lower(name) = 'dresses' AND lower(type) = 'apparel'
      ORDER BY id LIMIT 1
    )
WHERE id = 'aec77d9e-c1d0-4678-82b2-60c6f33531ae' AND name = 'V-neck Shirt';

INSERT INTO public.inventory_demo_category (category_id, is_demo_item, created_at, modified_at)
SELECT category_id, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM public.inventory_item
WHERE id = 'aec77d9e-c1d0-4678-82b2-60c6f33531ae' AND name = 'V-Neck Frock'
  AND EXISTS (
    SELECT 1 FROM public.inventory_demo_category
    WHERE category_id = '8c8d034c-cf5e-45a4-9cef-ca95c0274f27' AND is_demo_item
  )
ON CONFLICT (category_id) DO NOTHING;
