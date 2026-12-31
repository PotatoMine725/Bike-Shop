import { Link, Route, Routes } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AccountPage } from '@/features/account/AccountPage'
import { AuthPage } from '@/features/auth/AuthPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { CartPage } from '@/features/cart/CartPage'
import { HomePage } from '@/features/catalog/HomePage'
import { ProductDetailPage } from '@/features/catalog/ProductDetailPage'
import { ProductListPage } from '@/features/catalog/ProductListPage'
import { CheckoutCancelPage } from '@/features/checkout/CheckoutCancelPage'
import { CheckoutPage } from '@/features/checkout/CheckoutPage'
import { CheckoutSuccessPage } from '@/features/checkout/CheckoutSuccessPage'
import { ComparePage } from '@/features/compare/ComparePage'
import { DataDeletionPage } from '@/features/legal/DataDeletionPage'
import { PrivacyPolicyPage } from '@/features/legal/PrivacyPolicyPage'
import { TermsOfServicePage } from '@/features/legal/TermsOfServicePage'
import { MyOrdersPage } from '@/features/orders/MyOrdersPage'
import { StoreLayout } from '@/layouts/StoreLayout'
import { messages } from '@/lib/messages'

const placeholders = [['auth/callback', messages.authCallback]] as const

function NotFoundPage() {
  return (
    <section className="mx-auto max-w-2xl py-8 text-center sm:py-14">
      <div className="rounded-3xl border border-neutral-200/90 bg-white px-6 py-12 shadow-sm sm:px-12 sm:py-16">
        <span className="inline-flex items-center rounded-full bg-orange-50 px-3.5 py-1 text-xs font-extrabold tracking-widest text-orange-600 uppercase">
          404
        </span>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-neutral-950 sm:text-4xl">
          {messages.notFound}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-neutral-600">
          {messages.notFoundDescription}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600"
            to="/"
          >
            {messages.backHome}
          </Link>
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
            to="/products"
          >
            {messages.homePrimaryCta}
          </Link>
        </div>
      </div>
    </section>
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
        <Route path="privacy" element={<PrivacyPolicyPage />} />
        <Route path="data-deletion" element={<DataDeletionPage />} />
        <Route path="terms" element={<TermsOfServicePage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        {placeholders.map(([path, title]) => (
          <Route key={path} path={path} element={<PlaceholderPage title={title} />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}