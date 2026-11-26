import importlib.util
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import openai
import httpx

os.environ.setdefault('OPENAI_API_KEY', 'isolated-test-key')
spec = importlib.util.spec_from_file_location('recommend_service', Path(__file__).resolve().parents[1] / 'get_user_size_latest.py')
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)
IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg=='

class RecommendationTests(unittest.TestCase):
    def setUp(self):
        self.client = service.app.test_client()
        self.create = Mock(return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='Size = M\nRecommended shirt colors = Blue\nRecommended shirts = product-1'))]))
        service.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=self.create)))

    def test_uses_supported_configurable_model_and_preserves_image_mime(self):
        response = self.client.post('/recommend', json={'image': 'data:image/jpeg;base64,' + IMAGE})
        self.assertEqual(response.status_code, 200)
        self.assertIn('Size = M', response.json['recommendations'])
        args = self.create.call_args.kwargs
        self.assertEqual(args['model'], service.MODEL)
        self.assertNotEqual(args['model'], 'gpt-4-turbo')
        self.assertTrue(args['messages'][0]['content'][1]['image_url']['url'].startswith('data:image/jpeg;'))
        self.assertEqual(args['max_completion_tokens'], 1000)

    def test_unusable_photo_requests_retake(self):
        self.create.return_value.choices[0].message.content = 'RETAKE_PHOTO'
        response = self.client.post('/recommend', json={'image': IMAGE, 'products': []})
        self.assertEqual(response.status_code, 422)
        self.assertIn('head to feet', response.json['error'])

    def test_invalid_images_do_not_call_provider(self):
        for data in [{}, {'image': None}, {'image': ''}, {'image': 'not-valid-base64'}, {'image': 'data:image/svg+xml;base64,' + IMAGE}]:
            with self.subTest(data=data):
                self.assertEqual(self.client.post('/recommend', json=data).status_code, 400)
        self.create.assert_not_called()

    def test_live_catalogue_requests_a_shortlist_instead_of_every_product(self):
        products = [{'id': 'current-product', 'name': 'Current Blue Shirt', 'colors': ['Blue'], 'sizes': ['M']}]
        response = self.client.post('/recommend', json={'image': IMAGE, 'products': products})
        self.assertEqual(response.status_code, 200)
        prompt = self.create.call_args.kwargs['messages'][0]['content'][0]['text']
        self.assertIn('at most four', prompt)
        self.assertIn('current-product', prompt)
        self.assertNotIn('Always include all product IDs', prompt)
        self.assertNotIn('Threaded Dreams Tee', prompt)

    def test_invalid_catalogue_does_not_call_provider(self):
        for products in ['bad-data', [None], [{'name': 'Missing ID'}]]:
            with self.subTest(products=products):
                self.assertEqual(self.client.post('/recommend', json={'image': IMAGE, 'products': products}).status_code, 400)
        self.create.assert_not_called()

    def test_provider_failure_has_safe_retryable_error(self):
        self.create.side_effect = openai.NotFoundError('private provider details', response=httpx.Response(404, request=httpx.Request('POST', 'https://api.openai.com')), body={})
        response = self.client.post('/recommend', json={'image': IMAGE})
        self.assertEqual(response.status_code, 502)
        self.assertIn('temporarily unavailable', response.json['error'])
        self.assertNotIn('private provider', response.json['error'])

    def test_timeout_and_empty_reply(self):
        self.create.side_effect = openai.APITimeoutError(request=httpx.Request('POST', 'https://api.openai.com'))
        self.assertEqual(self.client.post('/recommend', json={'image': IMAGE}).status_code, 504)
        self.create.side_effect = None
        self.create.return_value = SimpleNamespace(choices=[])
        self.assertEqual(self.client.post('/recommend', json={'image': IMAGE}).status_code, 502)

if __name__ == '__main__':
    unittest.main()
