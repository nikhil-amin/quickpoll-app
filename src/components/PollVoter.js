'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Title, Tooltip } from 'chart.js';
import { useRouter } from 'next/navigation';
import { ApiError, closePoll, deletePoll, getCreatorKey, getPoll, vote } from '@/lib/api';
import { useBrowserValue } from '@/lib/useBrowserValue';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

// While a poll is open and this tab is showing, results refresh this often.
const REFRESH_MS = 3000;

const chartOptions = {
  responsive: true,
  plugins: {
    legend: { display: false },
    title: { display: false },
  },
  scales: {
    y: { beginAtZero: true, ticks: { stepSize: 1 } },
  },
  animation: { duration: 600, easing: 'easeInOutQuart' },
};

function chartData(options) {
  return {
    labels: options.map((option) => option.text.substring(0, 30) + (option.text.length > 30 ? '...' : '')),
    datasets: [
      {
        label: 'Votes',
        data: options.map((option) => option.votes),
        backgroundColor: options.map((_, index) => `hsl(${(index * 360) / options.length}, 70%, 60%)`),
        borderColor: options.map((_, index) => `hsl(${(index * 360) / options.length}, 70%, 50%)`),
        borderWidth: 1,
      },
    ],
  };
}

export default function PollVoter({ code }) {
  const [poll, setPoll] = useState(null);
  const [myVote, setMyVote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const isCreator = useBrowserValue(() => Boolean(getCreatorKey(code)), false);
  const shareUrl = useBrowserValue(() => `${window.location.origin}/poll/${code}`, '');
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestRequest.current;
    try {
      const data = await getPoll(code);
      if (requestId !== latestRequest.current) return; // a newer answer already arrived
      setPoll(data.poll);
      setMyVote(data.myVote);
      setNotFound(false);
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else setError(err.message);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [code]);

  // Fetch the poll when the page opens. load() only sets state after the request returns.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Refresh results while the poll is open and the tab is visible; stop when it ends or the page closes.
  const isOpen = poll?.status === 'open';
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOpen, load]);

  const handleVote = async (optionId) => {
    if (myVote || voting) return;
    setVoting(true);
    setError('');
    latestRequest.current++; // ignore any refresh that started before this vote
    try {
      const data = await vote(code, optionId);
      setPoll(data.poll);
      setMyVote(data.myVote);
    } catch (err) {
      if (err instanceof ApiError && err.body?.poll) {
        setPoll(err.body.poll);
        setMyVote(err.body.myVote ?? null);
      }
      setError(err.message);
    } finally {
      setVoting(false);
    }
  };

  const handleClose = async () => {
    if (!window.confirm('Stop voting on this poll now? Results stay visible.')) return;
    try {
      const data = await closePoll(code);
      setPoll(data.poll);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Delete this poll and all its votes? This cannot be undone.')) return;
    try {
      await deletePoll(code);
      router.push('/');
    } catch (err) {
      setError(err.message);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-300 rounded mb-4"></div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !poll) {
    return (
      <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
        <div className="text-center text-red-600">
          <h2 className="text-xl font-semibold mb-2">{notFound ? 'Poll Not Found' : "Couldn't load this poll"}</h2>
          <p>{notFound ? "This poll doesn't exist or has been deleted." : error}</p>
        </div>
      </div>
    );
  }

  const ended = poll.status !== 'open';
  const totalVotes = poll.totalVotes;
  const showResults = Boolean(myVote) || ended;

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      {/* Poll Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800 mb-2">{poll.title}</h1>
        {poll.description && <p className="text-gray-600 mb-4">{poll.description}</p>}

        <div className="flex items-center justify-between text-sm text-gray-500">
          <span>Total votes: {totalVotes}</span>
          <span className={ended ? 'text-red-500' : ''}>
            {poll.status === 'closed'
              ? 'Closed'
              : poll.status === 'expired'
                ? 'Expired'
                : `Closes ${new Date(poll.expiresAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`}
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 text-sm text-red-600">
          {error}
        </p>
      )}

      {/* Voting Interface */}
      {!showResults && (
        <div className="mb-6">
          <h3 className="text-lg font-medium mb-4 text-gray-800">Choose your option:</h3>
          <div className="space-y-2">
            {poll.options.map((option) => (
              <button
                key={option.id}
                onClick={() => handleVote(option.id)}
                disabled={voting}
                className="w-full p-4 text-left bg-gray-50 hover:bg-blue-50 border border-gray-200 hover:border-blue-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-gray-900"
              >
                <span className="font-medium">{option.text}</span>
              </button>
            ))}
          </div>

          {voting && <p className="text-center text-blue-600 mt-4">Submitting your vote...</p>}
        </div>
      )}

      {/* Results */}
      {showResults && (
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-medium text-gray-800">Results</h3>
            {myVote && <span className="text-green-600 text-sm font-medium">✓ You voted</span>}
          </div>

          <div className="space-y-3 mb-6">
            {poll.options.map((option) => {
              const percentage = totalVotes > 0 ? ((option.votes / totalVotes) * 100).toFixed(1) : 0;
              const isSelected = option.id === myVote;

              return (
                <div
                  key={option.id}
                  className={`p-3 rounded-lg border ${isSelected ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}
                >
                  <div className="flex justify-between items-center mb-2">
                    <span className={`font-medium ${isSelected ? 'text-blue-800' : 'text-gray-800'}`}>
                      {option.text}
                      {isSelected && ' ✓'}
                    </span>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-gray-800">{percentage}%</div>
                      <div className="text-xs text-gray-500">
                        {option.votes} {option.votes === 1 ? 'vote' : 'votes'}
                      </div>
                    </div>
                  </div>

                  <div className="w-full bg-gray-200 rounded-full h-3">
                    <div
                      className={`h-3 rounded-full transition-all duration-1000 ${isSelected ? 'bg-blue-600' : 'bg-gray-400'}`}
                      style={{ width: `${percentage}%` }}
                    ></div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalVotes > 0 && (
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="text-md font-medium mb-3 text-center text-gray-800">Visual Results</h4>
              <Bar data={chartData(poll.options)} options={chartOptions} />
            </div>
          )}
        </div>
      )}

      {/* Share Poll */}
      <div className="border-t pt-4">
        <p className="text-sm text-gray-600 mb-2">Share this poll:</p>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={shareUrl}
            readOnly
            className="flex-1 px-3 py-2 text-xs text-gray-900 border border-gray-300 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
            style={{ minWidth: 0 }}
            aria-label="Poll link"
          />
          <button
            onClick={copyLink}
            className="px-3 py-2 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <p className="mt-3 text-sm text-gray-600">
          Or share the code <span className="font-mono font-semibold tracking-wider text-gray-900">{poll.code}</span>
        </p>
      </div>

      {/* Creator controls: only the browser that made the poll has its key */}
      {isCreator && (
        <div className="border-t mt-4 pt-4 flex flex-wrap gap-2">
          {!ended && (
            <button
              onClick={handleClose}
              className="px-3 py-2 text-sm border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-50 transition"
            >
              Close voting
            </button>
          )}
          <button
            onClick={handleDelete}
            className="px-3 py-2 text-sm border border-red-300 text-red-700 rounded-lg hover:bg-red-50 transition"
          >
            Delete poll
          </button>
        </div>
      )}
    </div>
  );
}
