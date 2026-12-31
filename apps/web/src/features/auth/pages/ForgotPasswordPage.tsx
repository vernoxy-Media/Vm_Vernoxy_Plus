import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { customFetch, ForgotPasswordResponseDto } from '@vernoxy-pulse/api-client';
import { AuthLayout } from '@/shared/layouts/AuthLayout';
import { Spinner } from '@/shared/ui/Loader';

const forgotSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
});

type ForgotFormValues = z.infer<typeof forgotSchema>;

export const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialEmail = searchParams.get('email') || '';
  const [isSuccess, setIsSuccess] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: {
      email: initialEmail,
    },
  });

  const onSubmit = async (values: ForgotFormValues) => {
    setServerError(null);
    try {
      await customFetch<ForgotPasswordResponseDto>('/api/v1/auth/password/forgot', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSubmittedEmail(values.email);
      setIsSuccess(true);
    } catch (err: any) {
      // The API answers the same for every email, so an error here says nothing about whether the account exists
      setServerError(
        err?.status === 429
          ? 'Too many requests. Please wait a minute and try again.'
          : 'We could not send your request. Please check your connection and try again.',
      );
    }
  };

  if (isSuccess) {
    return (
      <AuthLayout
        title="Check your inbox"
        subtitle="If an account exists with that email, we have sent a 6-digit reset code to it. The code is valid for 10 minutes."
      >
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-800">
            <MailCheck className="h-6 w-6" />
          </div>
          <p className="text-sm text-slate-600">
            Check your spam folder if you do not receive the email within a couple of minutes.
          </p>
          <p className="text-sm font-medium text-slate-700">
            Didn't get the email? Ask your Admin to reset your password.
          </p>
          <div className="w-full pt-2 space-y-2">
            <button
              type="button"
              id="proceed-to-reset-button"
              onClick={() => navigate('/reset-password', { state: { email: submittedEmail } })}
              className="min-h-11 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              Enter Reset Code
            </button>
            <Link
              to="/login"
              className="inline-flex items-center text-xs text-slate-500 hover:text-slate-800 pt-2"
            >
              <ArrowLeft className="mr-1 h-3.5 w-3.5" />
              Back to login
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your verified work email address and we'll send you a password reset code"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div
            id="forgot-error-alert"
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800 border border-red-200"
          >
            {serverError}
          </div>
        )}
        <div>
          <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700">
            Email address
          </label>
          <div className="mt-1">
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'forgot-email-error' : undefined}
              className={`block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                errors.email ? 'border-red-500' : 'border-slate-300'
              }`}
              placeholder="user@vernoxy.com"
            />
          </div>
          {errors.email && (
            <p id="forgot-email-error" className="mt-1 text-xs text-red-600" aria-live="polite">
              {errors.email.message}
            </p>
          )}
        </div>

        <div className="pt-2">
          <button
            type="submit"
            id="forgot-submit-button"
            disabled={isSubmitting}
            className="flex min-h-11 w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 transition"
          >
            {isSubmitting ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Sending code...
              </>
            ) : (
              'Send Reset Code'
            )}
          </button>
        </div>

        <div className="text-center pt-2">
          <Link
            to="/login"
            className="inline-flex items-center text-xs text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="mr-1 h-3.5 w-3.5" />
            Back to login
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
};
