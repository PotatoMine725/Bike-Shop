import { Link, Route, Routes } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AccountPage } from '@/features/account/AccountPage'
import { AuthPage } from '@/features/auth/AuthPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { CartPage } from '@/features/cart/CartPage'
import { HomePage } from '@/features/catalog/HomePage'
import { ProductDetailPage } from '@/features/catalog/ProductDetailPage'
import { ProductListPage } from '@/features/catalog/ProductListPage'
import { CheckoutCancelPage } from '@/features/checkout/CheckoutCancelPage'
import { CheckoutPage } from '@/features/checkout/CheckoutPage'
import { CheckoutSuccessPage } from '@/features/checkout/CheckoutSuccessPage'
import { ComparePage } from '@/features/compare/ComparePage'
import { MyOrdersPage } from '@/features/orders/MyOrdersPage'
import { StoreLayout } from '@/layouts/StoreLayout'
import { messages } from '@/lib/messages'

const placeholders = [['auth/callback', messages.authCallback]] as const

function NotFoundPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{messages.notFound}</h1>
      <Link
        className="mt-4 inline-block font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900"
        to="/"
      >
        {messages.backHome}
      </Link>
    </>
  )
}

export function StoreRoutes() {
  return (
    <Routes>
      <Route element={<StoreLayout />}>
        <Route index element={<HomePage />} />
        <Route path="products" element={<ProductListPage />} />
        <Route path="products/:slug" element={<ProductDetailPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="account/orders" element={<MyOrdersPage />} />
        <Route path="checkout/success" element={<CheckoutSuccessPage />} />
        <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="register" element={<AuthPage mode="register" />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        {placeholders.map(([path, title]) => (
          <Route key={path} path={path} element={<PlaceholderPage title={title} />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
